const Organization = require('../models/Organization');
const {
  validateSlugFormat,
  suggestShortSlug,
  buildAlternativeSlugs,
} = require('../utils/slug.util');
const { computePublicProfileCompletion, sanitizeSafeUrl } = require('../utils/hostelIdentity.util');
const cacheService = require('./cache.service');
const Hostel = require('../models/Hostel');
const Membership = require('../models/Membership');
const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const OrganizationFeature = require('../models/OrganizationFeature');
const Student = require('../models/Student');
const Room = require('../models/Room');
const User = require('../models/User');
const Settings = require('../models/Settings');
const { escapeRegex } = require('../utils/escapeRegex');
const { startSafeTransaction } = require('../utils/transaction');
const {
  isValidEmail,
  sendHostelOnboardingWelcomeEmail,
  sendWardenWelcomeEmail,
  getTrustedFrontendUrl,
} = require('../utils/email');
const { DEFAULT_FEATURES } = require('../constants/saas.constants');

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,40}$/;

function createHttpError(message, statusCode = 400, code = undefined) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function getInvitationExpiryHours() {
  const parsed = Number(process.env.INVITATION_TOKEN_EXPIRY_HOURS || 168);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 168;
}

function normalizePhoneDigits(phone) {
  return String(phone || '').replace(/[^0-9]/g, '');
}
const {
  getPublishedPlanOrFail,
  validatePlanAndCycle,
  getPlanPriceForCycle,
  buildPricingSnapshot,
  syncOrganizationFeatures,
  buildHistoryEntry,
  evaluateNearExpiry,
  getNearExpiryThresholdDays,
} = require('./subscriptionLifecycle.service');
const { calculateSubscriptionPeriod } = require('../utils/subscriptionPeriod');

const organizationService = {
  async getAllOrganizations(query = {}) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 15));
    const skip = (page - 1) * limit;

    const filter = { isDeleted: false };
    if (query.status && query.status !== 'ALL') filter.status = query.status;
    if (query.search) {
      const safeSearch = escapeRegex(query.search);
      if (safeSearch) {
        const searchRegex = { $regex: safeSearch, $options: 'i' };
        filter.$or = [
          { name: searchRegex },
          { slug: searchRegex },
          { contactEmail: searchRegex },
        ];
      }
    }

    const [organizations, total] = await Promise.all([
      Organization.find(filter)
        .populate({
          path: 'subscriptionId',
          populate: {
            path: 'planId',
            select: 'name code priceMonthly priceYearly limits trialEligible trialDays',
          },
        })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Organization.countDocuments(filter),
    ]);

    if (organizations.length === 0) {
      return {
        organizations: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const orgIds = organizations.map((o) => o._id);

    // High-performance batch aggregation scoped only to the current page
    const [hostelGroups, studentGroups, roomGroups] = await Promise.all([
      Hostel.aggregate([
        { $match: { organizationId: { $in: orgIds }, isDeleted: false } },
        { $group: { _id: '$organizationId', count: { $sum: 1 } } },
      ]),
      Student.aggregate([
        { $match: { organizationId: { $in: orgIds }, isActive: true } },
        { $group: { _id: '$organizationId', count: { $sum: 1 } } },
      ]),
      Room.aggregate([
        { $match: { organizationId: { $in: orgIds } } },
        { $group: { _id: '$organizationId', count: { $sum: 1 } } },
      ]),
    ]);

    const hostelMap = new Map(hostelGroups.map((g) => [String(g._id), g.count]));
    const studentMap = new Map(studentGroups.map((g) => [String(g._id), g.count]));
    const roomMap = new Map(roomGroups.map((g) => [String(g._id), g.count]));

    const orgsWithMetrics = organizations.map((org) => {
      const orgIdStr = String(org._id);
      const sub = org.subscriptionId;
      const plan = sub?.planId;
      const snap = sub?.pricingSnapshot;
      return {
        ...org,
        id: org._id,
        hostelCount: hostelMap.get(orgIdStr) || 0,
        studentCount: studentMap.get(orgIdStr) || 0,
        roomCount: roomMap.get(orgIdStr) || 0,
        subscriptionSummary: sub
          ? {
              status: sub.status,
              activationMethod: sub.activationMethod || 'PENDING',
              billingCycle: snap?.billingCycle || sub.billingCycle,
              planId: plan?._id || snap?.planId,
              planName: snap?.planName || plan?.name || null,
              planCode: snap?.planCode || plan?.code || null,
              agreedPriceRupees:
                snap?.agreedPriceRupees ??
                sub.agreedPriceRupees ??
                sub.amount ??
                null,
              currentPeriodEnd: sub.currentPeriodEnd,
              trialEndsAt: sub.trialEndsAt,
            }
          : null,
      };
    });

    return {
      organizations: orgsWithMetrics,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getOrganizationById(id) {
    const org = await Organization.findById(id).populate({
      path: 'subscriptionId',
      populate: { path: 'planId' },
    });
    if (!org) throw new Error('Organization not found');

    const [hostels, memberships, features, subscription, studentCount, roomCount, thresholdDays] =
      await Promise.all([
        Hostel.find({ organizationId: id, isDeleted: false }),
        Membership.find({ organizationId: id }).populate('userId', 'name email username'),
        OrganizationFeature.find({ organizationId: id }),
        Subscription.findOne({ organizationId: id }).populate('planId'),
        Student.countDocuments({ organizationId: id, isActive: true }),
        Room.countDocuments({ organizationId: id }),
        getNearExpiryThresholdDays(),
      ]);

    const subObj = subscription
      ? {
          ...subscription.toObject(),
          nearExpiry: evaluateNearExpiry(subscription, thresholdDays),
        }
      : null;

    return {
      ...org.toObject(),
      id: org._id,
      hostels,
      memberships,
      features,
      subscription: subObj,
      studentCount,
      roomCount,
    };
  },

  async checkAvailability({ username, email, secondUsername, secondEmail } = {}) {
    const cleanEmail = email ? String(email).toLowerCase().trim() : '';
    const cleanUsername = username ? String(username).trim() : '';
    const cleanUsernameLower = cleanUsername.toLowerCase();

    const cleanSecondEmail = secondEmail ? String(secondEmail).toLowerCase().trim() : '';
    const cleanSecondUsername = secondUsername ? String(secondUsername).trim() : '';
    const cleanSecondUsernameLower = cleanSecondUsername.toLowerCase();

    const result = {
      email: { provided: Boolean(cleanEmail), valid: true, available: true, message: null },
      username: { provided: Boolean(cleanUsername), valid: true, available: true, message: null },
      secondEmail: { provided: Boolean(cleanSecondEmail), valid: true, available: true, message: null },
      secondUsername: { provided: Boolean(cleanSecondUsername), valid: true, available: true, message: null },
    };

    const orClauses = [];
    if (cleanEmail) {
      if (!isValidEmail(cleanEmail)) {
        result.email.valid = false;
        result.email.available = false;
        result.email.message = 'Invalid email address format';
      } else {
        orClauses.push({ email: cleanEmail });
      }
    }

    if (cleanUsername) {
      if (!USERNAME_REGEX.test(cleanUsername)) {
        result.username.valid = false;
        result.username.available = false;
        result.username.message = 'Username must be 3-40 characters (letters, numbers, ., _, -)';
      } else {
        orClauses.push({ usernameLower: cleanUsernameLower }, { username: cleanUsername });
      }
    }

    if (cleanSecondEmail) {
      if (!isValidEmail(cleanSecondEmail)) {
        result.secondEmail.valid = false;
        result.secondEmail.available = false;
        result.secondEmail.message = 'Invalid email address format';
      } else if (cleanEmail && cleanSecondEmail === cleanEmail) {
        result.secondEmail.available = false;
        result.secondEmail.message = 'Warden email must differ from Hostel Admin email';
      } else {
        orClauses.push({ email: cleanSecondEmail });
      }
    }

    if (cleanSecondUsername) {
      if (!USERNAME_REGEX.test(cleanSecondUsername)) {
        result.secondUsername.valid = false;
        result.secondUsername.available = false;
        result.secondUsername.message = 'Username must be 3-40 characters (letters, numbers, ., _, -)';
      } else if (cleanUsernameLower && cleanSecondUsernameLower === cleanUsernameLower) {
        result.secondUsername.available = false;
        result.secondUsername.message = 'Warden username must differ from Hostel Admin username';
      } else {
        orClauses.push({ usernameLower: cleanSecondUsernameLower }, { username: cleanSecondUsername });
      }
    }

    if (orClauses.length > 0) {
      const existingUsers = await User.find({ $or: orClauses })
        .select('email username usernameLower')
        .lean();

      for (const u of existingUsers) {
        const uEmail = String(u.email || '').toLowerCase();
        const uUsername = String(u.usernameLower || u.username || '').toLowerCase();

        if (cleanEmail && uEmail === cleanEmail) {
          result.email.available = false;
          result.email.message = `Email '${cleanEmail}' is already registered`;
        }
        if (cleanSecondEmail && uEmail === cleanSecondEmail) {
          result.secondEmail.available = false;
          result.secondEmail.message = `Email '${cleanSecondEmail}' is already registered`;
        }
        if (cleanUsernameLower && uUsername === cleanUsernameLower) {
          result.username.available = false;
          result.username.message = `Username '${cleanUsername}' is already taken`;
        }
        if (cleanSecondUsernameLower && uUsername === cleanSecondUsernameLower) {
          result.secondUsername.available = false;
          result.secondUsername.message = `Username '${cleanSecondUsername}' is already taken`;
        }
      }
    }

    return result;
  },

  async createOrganization(data, creatorUserId) {
    if (!data.name || !data.name.trim()) {
      throw createHttpError('Organization name is required', 400);
    }
    if (!data.contactEmail || !data.contactEmail.trim() || !isValidEmail(data.contactEmail)) {
      throw createHttpError('Valid official contact email is required', 400);
    }

    const idempotencyKey =
      data.idempotencyKey && String(data.idempotencyKey).trim()
        ? String(data.idempotencyKey).trim()
        : null;

    if (idempotencyKey) {
      const existingByKey = await Organization.findOne({
        onboardingIdempotencyKey: idempotencyKey,
        isDeleted: false,
      });
      if (existingByKey) {
        const [existingHostel, existingSub, existingAdmin, existingWarden] = await Promise.all([
          Hostel.findOne({ organizationId: existingByKey._id }).sort({ createdAt: 1 }),
          existingByKey.subscriptionId
            ? Subscription.findById(existingByKey.subscriptionId)
            : Subscription.findOne({ organizationId: existingByKey._id }),
          existingByKey.primaryAdminUserId
            ? User.findById(existingByKey.primaryAdminUserId)
            : User.findOne({ activeOrganizationId: existingByKey._id, role: 'admin' }),
          existingByKey.primaryWardenUserId
            ? User.findById(existingByKey.primaryWardenUserId)
            : User.findOne({ activeOrganizationId: existingByKey._id, role: 'warden' }),
        ]);

        return {
          idempotentReplay: true,
          organization: existingByKey,
          hostel: existingHostel,
          subscription: existingSub,
          adminUser: existingAdmin,
          adminAccount: existingAdmin
            ? {
                id: existingAdmin._id,
                name: existingAdmin.name,
                email: existingAdmin.email,
                username: existingAdmin.username,
                phone: existingAdmin.phone || '',
                role: existingAdmin.role,
                status: existingAdmin.status,
                invitationEmailStatus: existingAdmin.invitationEmailStatus,
                invitationEmailSentAt: existingAdmin.invitationEmailSentAt,
                invitationEmailError: existingAdmin.invitationEmailError,
              }
            : null,
          wardenAccount: existingWarden
            ? {
                id: existingWarden._id,
                name: existingWarden.name,
                email: existingWarden.email,
                username: existingWarden.username,
                phone: existingWarden.phone || '',
                role: existingWarden.role,
                status: existingWarden.status,
                invitationEmailStatus: existingWarden.invitationEmailStatus,
                invitationEmailSentAt: existingWarden.invitationEmailSentAt,
                invitationEmailError: existingWarden.invitationEmailError,
              }
            : null,
        };
      }
    }

    const selectedPlan = await getPublishedPlanOrFail(
      { planId: data.planId, planCode: data.planCode },
      { requirePublished: true }
    );
    const billingCycle = validatePlanAndCycle({
      plan: selectedPlan,
      billingCycle: data.billingCycle || 'MONTHLY',
    });

    const requestedMode = String(data.activationMode || '').toUpperCase().trim();
    const isTrialRequested =
      requestedMode === 'FREE_TRIAL' ||
      (!requestedMode && data.trialDays !== undefined && Number(data.trialDays) > 0);

    let trialDays = 0;
    if (isTrialRequested) {
      if (selectedPlan.trialEligible === false) {
        throw createHttpError(
          `Free trial is not permitted for plan '${selectedPlan.name}'. Please activate via Online Payment or Voucher.`,
          400,
          'TRIAL_NOT_ELIGIBLE'
        );
      }
      trialDays =
        data.trialDays !== undefined && Number(data.trialDays) > 0
          ? Number(data.trialDays)
          : Number(selectedPlan.trialDays || 14);
      if (trialDays <= 0) {
        trialDays = 14;
      }
    }

    const rawSlugInput =
      data.slug && String(data.slug).trim() !== '' ? String(data.slug).trim() : suggestShortSlug(data.name);
    const slugValidation = validateSlugFormat(rawSlugInput);
    if (!slugValidation.valid) {
      throw createHttpError(slugValidation.message, 400, slugValidation.status || 'INVALID_SLUG');
    }
    const slug = slugValidation.slug;
    const existing = await Organization.findOne({
      isDeleted: { $ne: true },
      $or: [{ slug }, { slugAliases: slug }],
    });
    if (existing) {
      const suggestions = buildAlternativeSlugs(slug, data.city);
      const err = createHttpError(
        `Public URL "/${slug}" is already in use. Try: ${suggestions.join(', ')}`,
        409,
        'SLUG_CONFLICT'
      );
      err.suggestions = suggestions;
      throw err;
    }

    const adminName = data.adminName && data.adminName.trim() ? data.adminName.trim() : null;
    if (!adminName) {
      throw createHttpError('Hostel Admin full name is required', 400);
    }
    const adminEmail = data.adminEmail ? data.adminEmail.toLowerCase().trim() : null;
    if (!adminEmail || !isValidEmail(adminEmail)) {
      throw createHttpError('Valid Hostel Admin email address is required', 400);
    }
    const adminUsername = data.adminUsername ? data.adminUsername.trim() : '';
    if (!adminUsername || !USERNAME_REGEX.test(adminUsername)) {
      throw createHttpError('Hostel Admin username must be 3-40 characters (letters, numbers, ., _, -)', 400);
    }

    const wardenName = data.wardenName && data.wardenName.trim() ? data.wardenName.trim() : null;
    if (!wardenName) {
      throw createHttpError('Warden full name is required', 400);
    }
    const wardenEmail = data.wardenEmail ? data.wardenEmail.toLowerCase().trim() : null;
    if (!wardenEmail || !isValidEmail(wardenEmail)) {
      throw createHttpError('Valid Warden email address is required', 400);
    }
    const wardenUsername = data.wardenUsername ? data.wardenUsername.trim() : null;
    if (!wardenUsername || !USERNAME_REGEX.test(wardenUsername)) {
      throw createHttpError('Warden username must be 3-40 characters (letters, numbers, ., _, -)', 400);
    }
    const wardenPhone = data.wardenPhone ? data.wardenPhone.trim() : '';
    if (normalizePhoneDigits(wardenPhone).length < 7) {
      throw createHttpError('Valid Warden mobile number is required', 400);
    }

    if (adminEmail === wardenEmail) {
      throw createHttpError('Hostel Admin and Warden must have distinct email addresses', 409, 'EMAIL_CONFLICT');
    }
    if (adminUsername.toLowerCase() === wardenUsername.toLowerCase()) {
      throw createHttpError('Hostel Admin and Warden must have distinct usernames', 409, 'USERNAME_CONFLICT');
    }

    const [existingAdminUser, existingWardenUser] = await Promise.all([
      User.findOne({
        $or: [
          { email: adminEmail },
          { usernameLower: adminUsername.toLowerCase() },
          { username: adminUsername },
        ],
      }),
      User.findOne({
        $or: [
          { email: wardenEmail },
          { usernameLower: wardenUsername.toLowerCase() },
          { username: wardenUsername },
        ],
      }),
    ]);

    if (existingAdminUser) {
      if (existingAdminUser.email === adminEmail) {
        throw createHttpError(`An account with email '${adminEmail}' already exists`, 409, 'EMAIL_CONFLICT');
      }
      throw createHttpError(`Username '${adminUsername}' is already taken`, 409, 'USERNAME_CONFLICT');
    }

    if (existingWardenUser) {
      if (existingWardenUser.email === wardenEmail) {
        throw createHttpError(`An account with email '${wardenEmail}' already exists`, 409, 'EMAIL_CONFLICT');
      }
      throw createHttpError(`Username '${wardenUsername}' is already taken`, 409, 'USERNAME_CONFLICT');
    }

    const branchCode = (data.branchCode || 'MAIN').toUpperCase().trim();
    const crypto = require('crypto');
    const expiryHours = getInvitationExpiryHours();
    const activationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    const rawAdminToken = crypto.randomBytes(32).toString('hex');
    const hashedAdminToken = crypto.createHash('sha256').update(rawAdminToken).digest('hex');
    const randomAdminTempPassword = crypto.randomBytes(24).toString('hex') + 'A1!';

    const rawWardenToken = crypto.randomBytes(32).toString('hex');
    const hashedWardenToken = crypto.createHash('sha256').update(rawWardenToken).digest('hex');
    const randomWardenTempPassword = crypto.randomBytes(24).toString('hex') + 'W1!';

    const tx = await startSafeTransaction();
    const createdTracker = {
      orgId: null,
      subscriptionId: null,
      hostelId: null,
      settingsId: null,
      adminUserId: null,
      wardenUserId: null,
      membershipIds: [],
    };

    let org;
    let subscription;
    let mainHostel;
    let adminUser;
    let wardenUser;

    try {

      const initialOrgStatus = isTrialRequested ? 'TRIAL' : 'PENDING_PAYMENT';
      const [createdOrg] = await Organization.create(
        [
          {
            name: data.name.trim(),
            legalName: data.legalName ? data.legalName.trim() : data.name.trim(),
            slug,
            contactEmail: data.contactEmail.toLowerCase().trim(),
            phone: data.phone || '',
            address: data.address || data.propertyAddress || '',
            city: data.city || '',
            state: data.state || '',
            pincode: data.pincode || '',
            country: data.country || 'India',
            // KYC fields remain optional on the backend API to stay compatible with
            // programmatic onboarding scripts (e.g. test_hostel_onboarding_warden.js);
            // mandatory 12-digit Aadhaar + document upload is enforced in the Super Admin UI wizard.
            aadhaarNumber: data.aadhaarNumber ? String(data.aadhaarNumber).trim() : '',
            aadhaarDocument: data.aadhaarDocument ? String(data.aadhaarDocument).trim() : '',
            gstin: data.gstin || '',
            pan: data.pan || '',
            orgType: data.orgType || 'Multi-Branch Chain',
            primaryColor: data.primaryColor || '#f59e0b',
            logo: data.logo ? sanitizeSafeUrl(data.logo) : undefined,
            tagline: data.tagline ? String(data.tagline).trim().slice(0, 160) : undefined,
            description: data.description ? String(data.description).trim().slice(0, 2000) : undefined,
            coverImage: data.coverImage ? sanitizeSafeUrl(data.coverImage) : undefined,
            amenities: Array.isArray(data.amenities) ? data.amenities : [],
            publicProfileStatus: computePublicProfileCompletion(
              {
                name: data.name,
                slug,
                address: data.address || data.propertyAddress || '',
                city: data.city || '',
                state: data.state || '',
                logo: data.logo || '',
                tagline: data.tagline || '',
                description: data.description || '',
                coverImage: data.coverImage || '',
                amenities: Array.isArray(data.amenities) ? data.amenities : [],
              },
              null
            ).derivedStatus,
            status: initialOrgStatus,
            ...(idempotencyKey ? { onboardingIdempotencyKey: idempotencyKey } : {}),
          },
        ],
        tx.options
      );
      org = createdOrg;
      createdTracker.orgId = org._id;

      // 2. Create Authoritative Subscription with Exact Selected Plan & Immutable Pricing Snapshot
      const now = new Date();
      const catalogPrice = getPlanPriceForCycle(selectedPlan, billingCycle);
      const snapshot = buildPricingSnapshot({
        plan: selectedPlan,
        billingCycle,
        agreedPriceRupees: catalogPrice,
        finalPayableRupees: catalogPrice,
        source: isTrialRequested ? 'ONBOARDING_FREE_TRIAL' : 'ONBOARDING',
      });

      let periodStart = now;
      let periodEnd;
      let trialStartsAt = undefined;
      let trialEndsAt = undefined;

      if (isTrialRequested) {
        trialStartsAt = now;
        trialEndsAt = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);
        periodEnd = trialEndsAt;
      } else {
        const calc = calculateSubscriptionPeriod({
          activationDate: now,
          billingCycle,
          durationCycles: 1,
        });
        periodStart = calc.periodStart;
        periodEnd = calc.periodEnd;
      }

      const subStatus = isTrialRequested ? 'TRIAL' : 'PENDING_PAYMENT';
      const activationMethod = isTrialRequested ? 'FREE_TRIAL' : 'PENDING';

      const [createdSub] = await Subscription.create(
        [
          {
            organizationId: org._id,
            planId: selectedPlan._id,
            status: subStatus,
            activationMethod,
            billingCycle,
            renewalMode: 'MANUAL',
            autoRenew: false,
            agreedPriceRupees: catalogPrice,
            amount: isTrialRequested ? 0 : catalogPrice,
            amountPaise: isTrialRequested ? 0 : Math.round(catalogPrice * 100),
            currency: (selectedPlan.currency || 'INR').toUpperCase(),
            pricingSnapshot: snapshot,
            startedAt: isTrialRequested ? now : undefined,
            trialStartsAt,
            trialEndsAt,
            trialUsed: isTrialRequested,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            history: [
              buildHistoryEntry({
                eventType: isTrialRequested ? 'TRIAL_STARTED' : 'ONBOARDING_SUBSCRIPTION_CREATED',
                toStatus: subStatus,
                toPlanId: selectedPlan._id,
                toPlanName: selectedPlan.name,
                billingCycle,
                amountRupees: isTrialRequested ? 0 : catalogPrice,
                activationMethod,
                actor: creatorUserId ? { _id: creatorUserId } : null,
                notes: isTrialRequested
                  ? `Onboarded with ${trialDays}-day free trial on ${selectedPlan.name} (${billingCycle})`
                  : `Onboarded with ${selectedPlan.name} (${billingCycle}); awaiting payment or voucher activation`,
              }),
            ],
          },
        ],
        tx.options
      );
      subscription = createdSub;
      createdTracker.subscriptionId = subscription._id;

      // 3. Initialize Feature Catalog synced strictly to selected plan
      const featuresToEnable =
        selectedPlan.includedFeatures?.length > 0 ? selectedPlan.includedFeatures : DEFAULT_FEATURES;
      await syncOrganizationFeatures(org._id, featuresToEnable, {
        enabled: isTrialRequested,
        session: tx.session,
      });

      // 4. Create First Property / Branch Hostel with Amenities & Policy
      const [createdHostel] = await Hostel.create(
        [
          {
            organizationId: org._id,
            name: data.branchName ? data.branchName.trim() : `${data.name} - Main Branch`,
            code: branchCode,
            address: data.propertyAddress || data.address || '',
            city: data.city || '',
            state: data.state || '',
            pincode: data.pincode || '',
            country: data.country || 'India',
            logo: data.logo ? sanitizeSafeUrl(data.logo) : undefined,
            tagline: data.tagline ? String(data.tagline).trim().slice(0, 160) : undefined,
            capacity: Number(data.capacity) || 100,
            floors: Number(data.floors) || 1,
            totalRooms: Number(data.totalRooms) || 10,
            genderType: data.genderType || 'GIRLS',
            amenities: Array.isArray(data.amenities) ? data.amenities : [],
            contactPhone: wardenPhone || data.phone || '',
            contactEmail: data.contactEmail.toLowerCase().trim(),
            wardenName,
            wardenPhone,
            emergencyContact: data.emergencyContact || '',
            status: 'ACTIVE',
            settings: {
              lateFeePerDay: Number(data.lateFeePerDay) || 20,
              gracePeriodDays: Number(data.gracePeriodDays) || 5,
              laundrySlotsPerDay: 1,
              monthlyRentDueDay: Number(data.monthlyRentDueDay) || 5,
              securityDeposit: Number(data.securityDeposit) || 5000,
              hasMess: data.hasMess !== false,
              messOffNoticeHours: Number(data.messOffNoticeHours) || 24,
              messRebatePerDay: Number(data.messRebatePerDay) || 120,
              laundrySlotsPerWeek: Number(data.laundrySlotsPerWeek) || 2,
              curfewTime: data.curfewTime || '21:30',
              parentConsentRequired: data.parentConsentRequired !== false,
            },
          },
        ],
        tx.options
      );
      mainHostel = createdHostel;
      createdTracker.hostelId = mainHostel._id;

      // Initialize hostel operational settings document
      const settingsDoc = await Settings.findOneAndUpdate(
        { organizationId: org._id, hostel: branchCode },
        {
          $setOnInsert: {
            organizationId: org._id,
            hostelId: mainHostel._id,
            hostel: branchCode,
            lateFeePerDay: Number(data.lateFeePerDay) || 20,
            gracePeriodDays: Number(data.gracePeriodDays) || 5,
            monthlyRentDueDay: Number(data.monthlyRentDueDay) || 5,
            securityDeposit: Number(data.securityDeposit) || 5000,
            curfewTime: data.curfewTime || '21:30',
            weeklyLaundrySlots: Number(data.laundrySlotsPerWeek) || 2,
            laundrySlotsPerWeek: Number(data.laundrySlotsPerWeek) || 2,
          },
        },
        { upsert: true, new: true, ...tx.options }
      );
      if (settingsDoc?._id) createdTracker.settingsId = settingsDoc._id;

      // 5. Create Primary Hostel Administrator Account
      const [createdAdmin] = await User.create(
        [
          {
            name: adminName,
            email: adminEmail,
            username: adminUsername,
            password: randomAdminTempPassword,
            phone: data.adminPhone || data.phone || '',
            role: 'admin',
            isPrimaryAdmin: true,
            isSuperAdmin: false,
            activeOrganizationId: org._id,
            activeHostelId: mainHostel._id,
            hostels: [mainHostel.code],
            status: 'INVITED',
            isActive: true,
            mustChangePassword: true,
            activationToken: hashedAdminToken,
            activationExpires,
            invitationEmailStatus: 'pending',
          },
        ],
        tx.options
      );
      adminUser = createdAdmin;
      createdTracker.adminUserId = adminUser._id;

      const [adminMembership] = await Membership.create(
        [
          {
            userId: adminUser._id,
            organizationId: org._id,
            role: 'ORGANIZATION_OWNER',
            hostelAccess: ['all', mainHostel.code, mainHostel._id.toString()],
            status: 'ACTIVE',
          },
        ],
        tx.options
      );
      createdTracker.membershipIds.push(adminMembership._id);

      // 6. Create Dedicated Warden Account
      const [createdWarden] = await User.create(
        [
          {
            name: wardenName,
            email: wardenEmail,
            username: wardenUsername,
            password: randomWardenTempPassword,
            phone: wardenPhone,
            role: 'warden',
            isPrimaryAdmin: false,
            isSuperAdmin: false,
            activeOrganizationId: org._id,
            activeHostelId: mainHostel._id,
            hostels: [mainHostel.code],
            status: 'INVITED',
            isActive: true,
            mustChangePassword: true,
            activationToken: hashedWardenToken,
            activationExpires,
            invitationEmailStatus: 'pending',
          },
        ],
        tx.options
      );
      wardenUser = createdWarden;
      createdTracker.wardenUserId = wardenUser._id;

      const [wardenMembership] = await Membership.create(
        [
          {
            userId: wardenUser._id,
            organizationId: org._id,
            role: 'WARDEN',
            hostelAccess: [mainHostel.code, mainHostel._id.toString()],
            status: 'ACTIVE',
          },
        ],
        tx.options
      );
      createdTracker.membershipIds.push(wardenMembership._id);

      org.subscriptionId = subscription._id;
      org.primaryAdminUserId = adminUser._id;
      org.primaryWardenUserId = wardenUser._id;
      await org.save(tx.options);

      if (creatorUserId && String(creatorUserId) !== String(adminUser._id)) {
        const [creatorMembership] = await Membership.create(
          [
            {
              userId: creatorUserId,
              organizationId: org._id,
              role: 'SUPER_ADMIN',
              hostelAccess: ['all'],
              status: 'ACTIVE',
            },
          ],
          tx.options
        );
        createdTracker.membershipIds.push(creatorMembership._id);
      }

      await tx.commit();
    } catch (persistErr) {
      await tx.abort();

      if (!tx.hasTransaction) {
        if (createdTracker.membershipIds.length > 0) {
          await Membership.deleteMany({ _id: { $in: createdTracker.membershipIds } }).catch(() => {});
        }
        const userIdsToDelete = [createdTracker.wardenUserId, createdTracker.adminUserId].filter(Boolean);
        if (userIdsToDelete.length > 0) {
          await User.deleteMany({ _id: { $in: userIdsToDelete } }).catch(() => {});
        }
        if (createdTracker.settingsId) {
          await Settings.deleteOne({ _id: createdTracker.settingsId }).catch(() => {});
        }
        if (createdTracker.hostelId) {
          await Hostel.deleteOne({ _id: createdTracker.hostelId }).catch(() => {});
        }
        if (createdTracker.orgId) {
          await OrganizationFeature.deleteMany({ organizationId: createdTracker.orgId }).catch(() => {});
        }
        if (createdTracker.subscriptionId) {
          await Subscription.deleteOne({ _id: createdTracker.subscriptionId }).catch(() => {});
        }
        if (createdTracker.orgId) {
          await Organization.deleteOne({ _id: createdTracker.orgId }).catch(() => {});
        }
      }

      if (persistErr?.code === 11000) {
        throw createHttpError('Duplicate organization, email, or username detected. Please review and try again.', 409, 'DUPLICATE_KEY');
      }
      throw persistErr;
    }

    // 7. Dispatch Separate Direct Activation Emails After Commit
    const frontendUrl = getTrustedFrontendUrl();
    const adminActivationLink = `${frontendUrl}/reset-password?token=${rawAdminToken}&type=activation`;
    const wardenActivationLink = `${frontendUrl}/reset-password?token=${rawWardenToken}&type=activation`;
    const loginLink = `${frontendUrl}/login?role=admin`;

    try {
      const adminMailResult = await sendHostelOnboardingWelcomeEmail({
        to: adminUser.email,
        name: adminUser.name,
        username: adminUser.username,
        orgName: org.name,
        branchName: mainHostel.name,
        role: 'Hostel Admin',
        activationLink: adminActivationLink,
        loginLink,
        expiryHours,
        correlationId: `onboard-admin-${adminUser._id}-${Date.now()}`,
      });

      if (adminMailResult) {
        adminUser.invitationEmailStatus = 'sent';
        adminUser.invitationEmailSentAt = new Date();
        adminUser.invitationEmailError = null;
      } else {
        adminUser.invitationEmailStatus = 'failed';
        adminUser.invitationEmailError = 'Email delivery transport returned unconfirmed status';
      }
    } catch (emailErr) {
      adminUser.invitationEmailStatus = 'failed';
      adminUser.invitationEmailError = emailErr.message;
    }
    await adminUser.save();

    try {
      const wardenMailResult = await sendWardenWelcomeEmail({
        to: wardenUser.email,
        wardenEmail: wardenUser.email,
        wardenName: wardenUser.name,
        wardenUsername: wardenUser.username,
        branchName: mainHostel.name,
        orgName: org.name,
        activationLink: wardenActivationLink,
        loginLink,
        expiryHours,
        correlationId: `onboard-warden-${wardenUser._id}-${Date.now()}`,
      });

      if (wardenMailResult) {
        wardenUser.invitationEmailStatus = 'sent';
        wardenUser.invitationEmailSentAt = new Date();
        wardenUser.invitationEmailError = null;
      } else {
        wardenUser.invitationEmailStatus = 'failed';
        wardenUser.invitationEmailError = 'Email delivery transport returned unconfirmed status';
      }
    } catch (wEmailErr) {
      wardenUser.invitationEmailStatus = 'failed';
      wardenUser.invitationEmailError = wEmailErr.message;
    }
    await wardenUser.save();

    await cacheService.invalidateKeys([
      cacheService.CACHE_KEYS.publicDirectoryEligibleOrgs(),
      cacheService.CACHE_KEYS.publicDirectoryFacets(),
      cacheService.CACHE_KEYS.publicSitemapXml(),
    ]);

    return {
      idempotentReplay: false,
      organization: org,
      hostel: mainHostel,
      subscription,
      plan: {
        id: selectedPlan._id,
        name: selectedPlan.name,
        code: selectedPlan.code,
      },
      adminUser,
      adminAccount: {
        id: adminUser._id,
        name: adminUser.name,
        email: adminUser.email,
        username: adminUser.username,
        phone: adminUser.phone || '',
        role: adminUser.role,
        status: adminUser.status,
        invitationEmailStatus: adminUser.invitationEmailStatus,
        invitationEmailSentAt: adminUser.invitationEmailSentAt,
        invitationEmailError: adminUser.invitationEmailError,
      },
      wardenAccount: {
        id: wardenUser._id,
        name: wardenUser.name,
        email: wardenUser.email,
        username: wardenUser.username,
        phone: wardenUser.phone || '',
        role: wardenUser.role,
        status: wardenUser.status,
        invitationEmailStatus: wardenUser.invitationEmailStatus,
        invitationEmailSentAt: wardenUser.invitationEmailSentAt,
        invitationEmailError: wardenUser.invitationEmailError,
      },
    };
  },

  async resendInvitation(userId) {
    const crypto = require('crypto');
    const user = await User.findById(userId);
    if (!user) throw createHttpError('User not found', 404);

    if (user.status === 'ACTIVE' && !user.activationToken) {
      return {
        alreadyActive: true,
        message: 'This account has already completed activation and established its password.',
        user,
      };
    }

    const expiryHours = getInvitationExpiryHours();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const activationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    user.activationToken = hashedToken;
    user.activationExpires = activationExpires;
    user.invitationEmailStatus = 'pending';
    user.invitationEmailError = null;
    await user.save();

    const frontendUrl = getTrustedFrontendUrl();
    const activationLink = `${frontendUrl}/reset-password?token=${rawToken}&type=activation`;
    const loginLink = `${frontendUrl}/login?role=admin`;

    const org = user.activeOrganizationId ? await Organization.findById(user.activeOrganizationId) : null;
    const orgName = org ? org.name : 'Hosteliq';

    const hostel = user.activeHostelId ? await Hostel.findById(user.activeHostelId) : (org ? await Hostel.findOne({ organizationId: org._id }) : null);
    const branchName = hostel ? hostel.name : 'Hostel Branch';

    let emailSent = false;

    if (user.role === 'admin') {
      try {
        const res = await sendHostelOnboardingWelcomeEmail({
          to: user.email,
          name: user.name,
          username: user.username,
          orgName,
          branchName,
          role: 'Hostel Admin',
          activationLink,
          loginLink,
          expiryHours,
          correlationId: `resend-admin-${user._id}-${Date.now()}`,
        });
        if (res) {
          user.invitationEmailStatus = 'sent';
          user.invitationEmailSentAt = new Date();
          user.invitationEmailError = null;
          emailSent = true;
        } else {
          user.invitationEmailStatus = 'failed';
          user.invitationEmailError = 'Email transport returned unconfirmed status';
        }
      } catch (err) {
        user.invitationEmailStatus = 'failed';
        user.invitationEmailError = err.message;
      }
    } else if (user.role === 'warden') {
      try {
        const res = await sendWardenWelcomeEmail({
          to: user.email,
          wardenEmail: user.email,
          wardenName: user.name,
          wardenUsername: user.username,
          branchName,
          orgName,
          activationLink,
          loginLink,
          expiryHours,
          correlationId: `resend-warden-${user._id}-${Date.now()}`,
        });
        if (res) {
          user.invitationEmailStatus = 'sent';
          user.invitationEmailSentAt = new Date();
          user.invitationEmailError = null;
          emailSent = true;
        } else {
          user.invitationEmailStatus = 'failed';
          user.invitationEmailError = 'Email transport returned unconfirmed status';
        }
      } catch (err) {
        user.invitationEmailStatus = 'failed';
        user.invitationEmailError = err.message;
      }
    }

    await user.save();

    return {
      success: emailSent,
      alreadyActive: false,
      emailSent,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        username: user.username,
        role: user.role,
        status: user.status,
        invitationEmailStatus: user.invitationEmailStatus,
        invitationEmailSentAt: user.invitationEmailSentAt,
        invitationEmailError: user.invitationEmailError,
      },
    };
  },

  async provisionWardenForHostel(hostelId, wardenData) {
    const crypto = require('crypto');
    const hostel = await Hostel.findById(hostelId);
    if (!hostel) throw new Error('Hostel branch not found');

    const org = await Organization.findById(hostel.organizationId);
    if (!org) throw new Error('Associated organization not found');

    const wardenName = wardenData.name && wardenData.name.trim() ? wardenData.name.trim() : null;
    if (!wardenName) throw new Error('Warden name is required');

    const wardenEmail = wardenData.email ? wardenData.email.toLowerCase().trim() : null;
    if (!wardenEmail || !isValidEmail(wardenEmail)) {
      throw createHttpError('Valid Warden email address is required', 400);
    }
    const wardenUsername = wardenData.username ? wardenData.username.trim() : null;
    if (!wardenUsername || !USERNAME_REGEX.test(wardenUsername)) {
      throw createHttpError('Warden username must be 3-40 characters (letters, numbers, ., _, -)', 400);
    }

    const existing = await User.findOne({
      $or: [
        { email: wardenEmail },
        { usernameLower: wardenUsername.toLowerCase() },
        { username: wardenUsername },
      ],
    });
    if (existing) {
      if (existing.email === wardenEmail) {
        throw createHttpError(`A user account with email '${wardenEmail}' already exists`, 409, 'EMAIL_CONFLICT');
      }
      throw createHttpError(`Username '${wardenUsername}' is already taken`, 409, 'USERNAME_CONFLICT');
    }

    const expiryHours = getInvitationExpiryHours();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const activationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);
    const randomTempPassword = crypto.randomBytes(24).toString('hex') + 'W1!';

    const wardenUser = await User.create({
      name: wardenName,
      email: wardenEmail,
      username: wardenUsername,
      password: randomTempPassword,
      phone: wardenData.phone ? wardenData.phone.trim() : '',
      role: 'warden',
      isPrimaryAdmin: false,
      isSuperAdmin: false,
      activeOrganizationId: org._id,
      activeHostelId: hostel._id,
      hostels: [hostel.code],
      status: 'INVITED',
      isActive: true,
      mustChangePassword: true,
      activationToken: hashedToken,
      activationExpires,
      invitationEmailStatus: 'pending',
    });

    await Membership.create({
      userId: wardenUser._id,
      organizationId: org._id,
      role: 'WARDEN',
      hostelAccess: [hostel.code, hostel._id.toString()],
      status: 'ACTIVE',
    });

    hostel.wardenName = wardenName;
    if (wardenData.phone) hostel.wardenPhone = wardenData.phone.trim();
    await hostel.save();

    const frontendUrl = getTrustedFrontendUrl();
    const activationLink = `${frontendUrl}/reset-password?token=${rawToken}&type=activation`;
    const loginLink = `${frontendUrl}/login?role=admin`;

    try {
      const res = await sendWardenWelcomeEmail({
        to: wardenUser.email,
        wardenEmail: wardenUser.email,
        wardenName: wardenUser.name,
        wardenUsername: wardenUser.username,
        branchName: hostel.name,
        orgName: org.name,
        activationLink,
        loginLink,
        expiryHours,
        correlationId: `provision-warden-${wardenUser._id}-${Date.now()}`,
      });
      if (res) {
        wardenUser.invitationEmailStatus = 'sent';
        wardenUser.invitationEmailSentAt = new Date();
        wardenUser.invitationEmailError = null;
      } else {
        wardenUser.invitationEmailStatus = 'failed';
        wardenUser.invitationEmailError = 'Email transport returned unconfirmed status';
      }
    } catch (err) {
      wardenUser.invitationEmailStatus = 'failed';
      wardenUser.invitationEmailError = err.message;
    }
    await wardenUser.save();

    return {
      wardenAccount: {
        id: wardenUser._id,
        name: wardenUser.name,
        email: wardenUser.email,
        username: wardenUser.username,
        role: wardenUser.role,
        status: wardenUser.status,
        invitationEmailStatus: wardenUser.invitationEmailStatus,
        invitationEmailSentAt: wardenUser.invitationEmailSentAt,
        invitationEmailError: wardenUser.invitationEmailError,
      },
    };
  },


  async updateOrganization(id, data) {
    const org = await Organization.findByIdAndUpdate(id, data, { new: true });
    if (!org) throw new Error('Organization not found');
    return org;
  },

  async suspendOrganization(id, isSuspended = true) {
    const org = await Organization.findByIdAndUpdate(
      id,
      { status: isSuspended ? 'SUSPENDED' : 'ACTIVE' },
      { new: true }
    );
    if (!org) throw new Error('Organization not found');

    if (isSuspended) {
      // Immediate security enforcement: revoke all active refresh tokens for all users in this tenant
      await User.updateMany({ activeOrganizationId: id }, { $set: { refreshTokens: [] } });
      // Deactivate associated hostel branches
      await Hostel.updateMany({ organizationId: id }, { $set: { status: 'INACTIVE' } });
    } else {
      // Reactivate associated hostel branches
      await Hostel.updateMany({ organizationId: id, status: 'INACTIVE' }, { $set: { status: 'ACTIVE' } });
    }

    return org;
  },
};

module.exports = { organizationService };
