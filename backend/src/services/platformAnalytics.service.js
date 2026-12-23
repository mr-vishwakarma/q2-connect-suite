const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const Student = require('../models/Student');
const Room = require('../models/Room');
const Subscription = require('../models/Subscription');
const AuditLog = require('../models/AuditLog');
const Plan = require('../models/Plan');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildTrailingMonthBuckets(count = 6) {
  const now = new Date();
  const buckets = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    buckets.push({
      key: `${y}-${m}`,
      label: MONTH_LABELS[d.getUTCMonth()],
    });
  }
  const windowStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1), 1));
  return { buckets, windowStart };
}

async function getTrailingSixMonthMetrics() {
  const { buckets, windowStart } = buildTrailingMonthBuckets(6);

  const [orgTrendRes, studentTrendRes, revenueTrendRes] = await Promise.all([
    Organization.aggregate([
      { $match: { isDeleted: false } },
      {
        $facet: {
          baseline: [{ $match: { createdAt: { $lt: windowStart } } }, { $count: 'count' }],
          monthly: [
            { $match: { createdAt: { $gte: windowStart } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
          ],
        },
      },
    ]),
    Student.aggregate([
      { $match: { isActive: true } },
      {
        $facet: {
          baseline: [{ $match: { createdAt: { $lt: windowStart } } }, { $count: 'count' }],
          monthly: [
            { $match: { createdAt: { $gte: windowStart } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
          ],
        },
      },
    ]),
    Payment.aggregate([
      {
        $match: {
          billingDomain: 'SAAS',
          status: 'CAPTURED',
        },
      },
      {
        $project: {
          effectiveDate: { $ifNull: ['$capturedAt', '$createdAt'] },
          amountRupees: { $toDouble: { $ifNull: ['$amountRupees', 0] } },
        },
      },
      { $match: { effectiveDate: { $gte: windowStart } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$effectiveDate' } },
          revenue: { $sum: '$amountRupees' },
        },
      },
    ]),
  ]);

  const orgMonthly = new Map((orgTrendRes[0]?.monthly || []).map((r) => [r._id, r.count]));
  const studentMonthly = new Map((studentTrendRes[0]?.monthly || []).map((r) => [r._id, r.count]));
  const revenueMonthly = new Map((revenueTrendRes || []).map((r) => [r._id, Math.round(Number(r.revenue || 0))]));

  let runningOrgs = orgTrendRes[0]?.baseline?.[0]?.count || 0;
  let runningStudents = studentTrendRes[0]?.baseline?.[0]?.count || 0;

  const series = buckets.map((b) => {
    runningOrgs += orgMonthly.get(b.key) || 0;
    runningStudents += studentMonthly.get(b.key) || 0;
    const revenue = revenueMonthly.get(b.key) || 0;
    return {
      month: b.label,
      organizations: runningOrgs,
      students: runningStudents,
      revenue,
    };
  });

  return series;
}

const platformAnalyticsService = {
  async getPlatformStats() {
    const [
      orgFacetRes,
      totalHostels,
      totalStudents,
      totalRooms,
      mrrAgg,
      collectionAgg,
      trailingSeries,
      recentActivity,
    ] = await Promise.all([
      Organization.aggregate([
        { $match: { isDeleted: false } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Hostel.countDocuments({ isDeleted: false }),
      Student.countDocuments({ isActive: true }),
      Room.countDocuments(),
      Subscription.aggregate([
        { $match: { status: 'ACTIVE' } },
        {
          $lookup: {
            from: 'plans',
            localField: 'planId',
            foreignField: '_id',
            pipeline: [{ $project: { priceMonthly: 1, priceYearly: 1 } }],
            as: 'plan',
          },
        },
        { $unwind: { path: '$plan', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            agreed: {
              $ifNull: [
                '$pricingSnapshot.agreedPriceRupees',
                { $ifNull: ['$agreedPriceRupees', { $ifNull: ['$amount', { $ifNull: ['$plan.priceMonthly', 0] }] }] },
              ],
            },
            billingCycle: 1,
          },
        },
        {
          $group: {
            _id: null,
            mrr: {
              $sum: {
                $cond: [
                  { $eq: ['$billingCycle', 'YEARLY'] },
                  { $round: [{ $divide: [{ $toDouble: { $ifNull: ['$agreed', 0] } }, 12] }, 0] },
                  { $toDouble: { $ifNull: ['$agreed', 0] } },
                ],
              },
            },
          },
        },
      ]),
      Invoice.aggregate([
        { $match: { invoiceType: 'SAAS_INVOICE', status: { $ne: 'VOID' } } },
        {
          $group: {
            _id: null,
            billedRupees: { $sum: { $toDouble: { $ifNull: ['$totalRupees', 0] } } },
            collectedRupees: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'PAID'] },
                  { $toDouble: { $ifNull: ['$totalRupees', 0] } },
                  0,
                ],
              },
            },
          },
        },
      ]),
      getTrailingSixMonthMetrics(),
      AuditLog.find().sort({ createdAt: -1, _id: -1 }).limit(10).lean(),
    ]);

    const orgStatusMap = new Map(orgFacetRes.map((r) => [r._id, r.count]));
    const totalOrganizations = orgFacetRes.reduce((sum, r) => sum + r.count, 0);
    const activeOrganizations = orgStatusMap.get('ACTIVE') || 0;
    const trialOrganizations = orgStatusMap.get('TRIAL') || 0;
    const suspendedOrganizations = orgStatusMap.get('SUSPENDED') || 0;

    // Calculate Platform MRR and invoice collection rate from MongoDB aggregations
    const monthlyRecurringRevenue = Number(mrrAgg[0]?.mrr || 0);
    const annualRecurringRevenue = monthlyRecurringRevenue * 12;

    const billedRupees = Number(collectionAgg[0]?.billedRupees || 0);
    const collectedRupees = Number(collectionAgg[0]?.collectedRupees || 0);
    const platformCollectionRate = billedRupees > 0
      ? Math.min(100, Math.round((collectedRupees / billedRupees) * 1000) / 10)
      : null;

    return {
      totalOrganizations,
      activeOrganizations,
      trialOrganizations,
      suspendedOrganizations,
      totalHostels,
      totalStudents,
      totalRooms,
      monthlyRecurringRevenue,
      annualRecurringRevenue,
      platformCollectionRate,
      recentActivity: recentActivity.map((log) => ({
        id: log._id,
        action: log.action,
        description: `${log.actorName || 'Admin'} performed ${log.action} on ${log.entityType}`,
        timestamp: log.createdAt,
        type: 'org',
      })),
      growthMetrics: {
        months: trailingSeries.map((s) => s.month),
        organizations: trailingSeries.map((s) => s.organizations),
        students: trailingSeries.map((s) => s.students),
        revenue: trailingSeries.map((s) => s.revenue),
      },
    };
  },

  async getDetailedPlatformAnalytics() {
    const [
      orgStatusAgg,
      totalHostels,
      totalStudents,
      plans,
      subFacetRes,
      roomAggregation,
      trailingSeries,
    ] = await Promise.all([
      Organization.aggregate([
        { $match: { isDeleted: false } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Hostel.countDocuments({ isDeleted: false }),
      Student.countDocuments({ isActive: true }),
      Plan.find({ isActive: true }).select('name').lean(),
      Subscription.aggregate([
        {
          $lookup: {
            from: 'plans',
            localField: 'planId',
            foreignField: '_id',
            pipeline: [{ $project: { name: 1, priceMonthly: 1 } }],
            as: 'plan',
          },
        },
        { $unwind: { path: '$plan', preserveNullAndEmptyArrays: true } },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  activeSubCount: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
                  trialSubCount: { $sum: { $cond: [{ $eq: ['$status', 'TRIAL'] }, 1, 0] } },
                  pastDueSubCount: { $sum: { $cond: [{ $eq: ['$status', 'PAST_DUE'] }, 1, 0] } },
                  mrr: {
                    $sum: {
                      $cond: [
                        { $eq: ['$status', 'ACTIVE'] },
                        {
                          $cond: [
                            { $eq: ['$billingCycle', 'YEARLY'] },
                            {
                              $round: [
                                {
                                  $divide: [
                                    {
                                      $toDouble: {
                                        $ifNull: [
                                          '$pricingSnapshot.agreedPriceRupees',
                                          { $ifNull: ['$agreedPriceRupees', { $ifNull: ['$amount', { $ifNull: ['$plan.priceMonthly', 0] }] }] },
                                        ],
                                      },
                                    },
                                    12,
                                  ],
                                },
                                0,
                              ],
                            },
                            {
                              $toDouble: {
                                $ifNull: [
                                  '$pricingSnapshot.agreedPriceRupees',
                                  { $ifNull: ['$agreedPriceRupees', { $ifNull: ['$amount', { $ifNull: ['$plan.priceMonthly', 0] }] }] },
                                ],
                              },
                            },
                          ],
                        },
                        0,
                      ],
                    },
                  },
                },
              },
            ],
            planDistribution: [
              { $match: { 'plan.name': { $exists: true, $ne: null } } },
              { $group: { _id: '$plan.name', count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      Room.aggregate([
        {
          $group: {
            _id: null,
            totalCapacity: { $sum: { $ifNull: ['$capacity', 0] } },
            totalOccupied: { $sum: { $ifNull: ['$occupiedCount', { $ifNull: ['$occupied', 0] }] } },
          },
        },
      ]),
      getTrailingSixMonthMetrics(),
    ]);

    const orgStatusMap = new Map(orgStatusAgg.map((r) => [r._id, r.count]));
    const totalOrgs = orgStatusAgg.reduce((sum, r) => sum + r.count, 0);
    const activeOrgs = orgStatusMap.get('ACTIVE') || 0;
    const trialOrgs = orgStatusMap.get('TRIAL') || 0;
    const suspendedOrgs = orgStatusMap.get('SUSPENDED') || 0;
    const cancelledOrgs = orgStatusMap.get('CANCELLED') || 0;

    // Build plan distribution preserving zero-count active plans
    const planCountMap = {};
    plans.forEach((p) => {
      planCountMap[p.name] = 0;
    });

    const subFacet = subFacetRes[0] || {};
    const subSummary = subFacet.summary?.[0] || {};
    for (const row of subFacet.planDistribution || []) {
      planCountMap[row._id] = row.count;
    }

    const mrr = Number(subSummary.mrr || 0);
    const activeSubCount = Number(subSummary.activeSubCount || 0);
    const trialSubCount = Number(subSummary.trialSubCount || 0);
    const pastDueSubCount = Number(subSummary.pastDueSubCount || 0);

    const roomData = roomAggregation[0] || { totalCapacity: 0, totalOccupied: 0 };
    const occupancyRate = roomData.totalCapacity > 0
      ? Math.round((roomData.totalOccupied / roomData.totalCapacity) * 100)
      : 0;

    const planDistribution = Object.keys(planCountMap).map((name) => ({
      name,
      count: planCountMap[name],
    }));

    const arr = mrr * 12;
    const arpu = activeOrgs > 0 ? Math.round(mrr / activeOrgs) : 0;

    return {
      overview: {
        totalOrgs,
        activeOrgs,
        trialOrgs,
        suspendedOrgs,
        cancelledOrgs,
        totalHostels,
        totalStudents,
        totalCapacity: roomData.totalCapacity,
        totalOccupied: roomData.totalOccupied,
        occupancyRate,
        mrr,
        arr,
        arpu,
        activeSubCount,
        trialSubCount,
        pastDueSubCount,
      },
      planDistribution,
      // Real trailing 6-month captured SaaS revenue & cumulative growth (zero synthetic multipliers)
      monthlyTrends: trailingSeries.map((s) => ({
        month: s.month,
        organizations: s.organizations,
        students: s.students,
        mrr: s.revenue,
        revenue: s.revenue,
      })),
    };
  },
};

module.exports = { platformAnalyticsService };

