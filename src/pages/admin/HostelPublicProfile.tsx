import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Copy,
  Eye,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';
import { QrCodeCard } from '@/components/common/QrCodeCard';
import { HostelIdentityView } from '@/components/hostel-identity/HostelIdentityView';
import {
  DEFAULT_BRAND_THEME,
  formatAmenityLabel,
} from '@/components/hostel-identity/hostelIdentityHelpers';
import {
  PUBLIC_PROFILE_STATUS_META,
  publicIdentityService,
  type CombinedHostelIdentityPayload,
  type HostelAccommodationCard,
  type HostelBrandTheme,
  type HostelHighlightItem,
  type HostelNearbyDestination,
  type OwnerProfileUpdatePayload,
  type PublicGalleryImage,
} from '@/services/api/publicIdentity.service';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { isWardenOnlyRole } from '@/utils/financialMask';
import { uploadMedia } from '@/utils/uploadService';

const STANDARD_AMENITIES = [
  'WIFI',
  'MESS_FOOD',
  'LAUNDRY',
  'CCTV_SECURITY',
  'SECURITY',
  'POWER_BACKUP',
  'DRINKING_WATER',
  'PARKING',
  'STUDY_ROOM',
  'HOUSEKEEPING',
  'COMMON_ROOM',
  'AC_ROOMS',
  'BIOMETRIC_ENTRY',
  'GYM',
  'HOT_WATER',
  'LIFT',
] as const;

const HIGHLIGHT_ICONS = [
  { value: 'shield', label: 'Security / Shield' },
  { value: 'leaf', label: 'Peaceful / Nature' },
  { value: 'users', label: 'Community' },
  { value: 'book', label: 'Study Friendly' },
  { value: 'utensils', label: 'Dining / Food' },
  { value: 'home', label: 'Home Comfort' },
  { value: 'sparkles', label: 'Modern Living' },
  { value: 'award', label: 'Trusted Quality' },
  { value: 'clock', label: '24/7 Support' },
  { value: 'heart', label: 'Student Care' },
] as const;

const NEARBY_CATEGORIES = [
  { value: 'college', label: 'College / University' },
  { value: 'hospital', label: 'Hospital / Clinic' },
  { value: 'bus', label: 'Bus Stop' },
  { value: 'railway', label: 'Railway Station' },
  { value: 'market', label: 'Market' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'shopping', label: 'Shopping Area' },
  { value: 'park', label: 'Park / Landmark' },
  { value: 'landmark', label: 'Other Landmark' },
] as const;

function toCanonicalSnapshot(values: {
  logo: string;
  logoFileId: string;
  coverImage: string;
  coverImageFileId: string;
  tagline: string;
  heroHeadline: string;
  highlightEyebrow: string;
  highlightTitle: string;
  highlightSubtitle: string;
  aboutHeading: string;
  aboutImage: string;
  aboutImageFileId: string;
  aboutVideoUrl: string;
  highlights: HostelHighlightItem[];
  description: string;
  diningInfo: string;
  accommodationInfo: string;
  amenities: string[];
  amenitiesBgImage: string;
  amenitiesBgImageFileId: string;
  accommodationCards: HostelAccommodationCard[];
  galleryImages: PublicGalleryImage[];
  locationMapImage: string;
  locationMapImageFileId: string;
  nearbyDestinations: HostelNearbyDestination[];
  brandTheme: HostelBrandTheme;
  address: string;
  city: string;
  state: string;
  pincode: string;
  publicPhone: string;
  publicEmail: string;
  googleMapsUrl: string;
  website: string;
}) {
  return {
    logo: values.logo,
    logoFileId: values.logoFileId,
    coverImage: values.coverImage,
    coverImageFileId: values.coverImageFileId,
    tagline: values.tagline,
    heroHeadline: values.heroHeadline,
    heroHighlight: values.highlightTitle.trim()
      ? {
          eyebrow: values.highlightEyebrow.trim(),
          title: values.highlightTitle.trim(),
          subtitle: values.highlightSubtitle.trim(),
        }
      : null,
    aboutHeading: values.aboutHeading,
    aboutImage: values.aboutImage,
    aboutImageFileId: values.aboutImageFileId,
    aboutVideoUrl: values.aboutVideoUrl,
    highlights: values.highlights,
    description: values.description,
    diningInfo: values.diningInfo,
    accommodationInfo: values.accommodationInfo,
    amenities: values.amenities,
    amenitiesBgImage: values.amenitiesBgImage,
    amenitiesBgImageFileId: values.amenitiesBgImageFileId,
    accommodationCards: values.accommodationCards,
    galleryImages: values.galleryImages,
    locationMapImage: values.locationMapImage,
    locationMapImageFileId: values.locationMapImageFileId,
    nearbyDestinations: values.nearbyDestinations,
    brandTheme: values.brandTheme,
    address: values.address,
    city: values.city,
    state: values.state,
    pincode: values.pincode,
    publicPhone: values.publicPhone,
    publicEmail: values.publicEmail,
    googleMapsUrl: values.googleMapsUrl,
    website: values.website,
  };
}

type CanonicalFormSnapshot = ReturnType<typeof toCanonicalSnapshot>;

function mapSectionToTab(section?: string): string {
  if (section === 'contact' || section === 'location') return 'location';
  if (section === 'spaces') return 'spaces';
  if (section === 'facilities') return 'facilities';
  if (section === 'theme') return 'theme';
  return 'identity';
}

export default function HostelPublicProfile() {
  const { user, isAdmin, isWarden } = useAuth();
  const { refetchBranches } = useHostel();
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);

  const [payload, setPayload] = useState<CombinedHostelIdentityPayload | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<CanonicalFormSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState('identity');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  // Core & Editorial Hero/About fields
  const [logo, setLogo] = useState('');
  const [logoFileId, setLogoFileId] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [coverImageFileId, setCoverImageFileId] = useState('');
  const [tagline, setTagline] = useState('');
  const [heroHeadline, setHeroHeadline] = useState('');
  const [highlightEyebrow, setHighlightEyebrow] = useState('');
  const [highlightTitle, setHighlightTitle] = useState('');
  const [highlightSubtitle, setHighlightSubtitle] = useState('');
  const [aboutHeading, setAboutHeading] = useState('');
  const [aboutImage, setAboutImage] = useState('');
  const [aboutImageFileId, setAboutImageFileId] = useState('');
  const [aboutVideoUrl, setAboutVideoUrl] = useState('');
  const [highlights, setHighlights] = useState<HostelHighlightItem[]>([]);
  const [description, setDescription] = useState('');
  const [diningInfo, setDiningInfo] = useState('');
  const [accommodationInfo, setAccommodationInfo] = useState('');

  // Spaces, Gallery & Facilities
  const [amenities, setAmenities] = useState<string[]>([]);
  const [amenitiesBgImage, setAmenitiesBgImage] = useState('');
  const [amenitiesBgImageFileId, setAmenitiesBgImageFileId] = useState('');
  const [accommodationCards, setAccommodationCards] = useState<HostelAccommodationCard[]>([]);
  const [galleryImages, setGalleryImages] = useState<PublicGalleryImage[]>([]);

  // Location, Contact & Brand Theme
  const [locationMapImage, setLocationMapImage] = useState('');
  const [locationMapImageFileId, setLocationMapImageFileId] = useState('');
  const [nearbyDestinations, setNearbyDestinations] = useState<HostelNearbyDestination[]>([]);
  const [brandTheme, setBrandTheme] = useState<HostelBrandTheme>({ ...DEFAULT_BRAND_THEME });
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [publicPhone, setPublicPhone] = useState('');
  const [publicEmail, setPublicEmail] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [website, setWebsite] = useState('');

  const hydrateForm = (data: CombinedHostelIdentityPayload) => {
    const f = data.editableFields;
    const nextLogo = f.logo || '';
    const nextLogoFileId = f.logoFileId || '';
    const nextCoverImage = f.coverImage || '';
    const nextCoverImageFileId = f.coverImageFileId || '';
    const nextTagline = f.tagline || '';
    const nextHeroHeadline = f.heroHeadline || '';
    const nextHighlightEyebrow = f.heroHighlight?.eyebrow || '';
    const nextHighlightTitle = f.heroHighlight?.title || '';
    const nextHighlightSubtitle = f.heroHighlight?.subtitle || '';
    const nextAboutHeading = f.aboutHeading || '';
    const nextAboutImage = f.aboutImage || '';
    const nextAboutImageFileId = f.aboutImageFileId || '';
    const nextAboutVideoUrl = f.aboutVideoUrl || '';
    const nextHighlights = f.highlights || [];
    const nextDescription = f.description || '';
    const nextDiningInfo = f.diningInfo || '';
    const nextAccommodationInfo = f.accommodationInfo || '';
    const nextAmenities = f.amenities || [];
    const nextAmenitiesBgImage = f.amenitiesBgImage || '';
    const nextAmenitiesBgImageFileId = f.amenitiesBgImageFileId || '';
    const nextAccommodationCards = f.accommodationCards || [];
    const nextGalleryImages = f.galleryImages || [];
    const nextLocationMapImage = f.locationMapImage || '';
    const nextLocationMapImageFileId = f.locationMapImageFileId || '';
    const nextNearbyDestinations = f.nearbyDestinations || [];
    const nextBrandTheme = f.brandTheme || { ...DEFAULT_BRAND_THEME };
    const nextAddress = f.address ?? data.onboardingSnapshot.address ?? '';
    const nextCity = f.city ?? data.onboardingSnapshot.city ?? '';
    const nextState = f.state ?? data.onboardingSnapshot.state ?? '';
    const nextPincode = f.pincode ?? data.onboardingSnapshot.pincode ?? '';
    const nextPublicPhone = f.publicPhone || '';
    const nextPublicEmail = f.publicEmail || '';
    const nextGoogleMapsUrl = f.googleMapsUrl || '';
    const nextWebsite = f.website || '';

    setPayload(data);
    setLogo(nextLogo);
    setLogoFileId(nextLogoFileId);
    setCoverImage(nextCoverImage);
    setCoverImageFileId(nextCoverImageFileId);
    setTagline(nextTagline);
    setHeroHeadline(nextHeroHeadline);
    setHighlightEyebrow(nextHighlightEyebrow);
    setHighlightTitle(nextHighlightTitle);
    setHighlightSubtitle(nextHighlightSubtitle);
    setAboutHeading(nextAboutHeading);
    setAboutImage(nextAboutImage);
    setAboutImageFileId(nextAboutImageFileId);
    setAboutVideoUrl(nextAboutVideoUrl);
    setHighlights(nextHighlights);
    setDescription(nextDescription);
    setDiningInfo(nextDiningInfo);
    setAccommodationInfo(nextAccommodationInfo);
    setAmenities(nextAmenities);
    setAmenitiesBgImage(nextAmenitiesBgImage);
    setAmenitiesBgImageFileId(nextAmenitiesBgImageFileId);
    setAccommodationCards(nextAccommodationCards);
    setGalleryImages(nextGalleryImages);
    setLocationMapImage(nextLocationMapImage);
    setLocationMapImageFileId(nextLocationMapImageFileId);
    setNearbyDestinations(nextNearbyDestinations);
    setBrandTheme(nextBrandTheme);
    setAddress(nextAddress);
    setCity(nextCity);
    setState(nextState);
    setPincode(nextPincode);
    setPublicPhone(nextPublicPhone);
    setPublicEmail(nextPublicEmail);
    setGoogleMapsUrl(nextGoogleMapsUrl);
    setWebsite(nextWebsite);
    setSavedSnapshot(
      toCanonicalSnapshot({
        logo: nextLogo,
        logoFileId: nextLogoFileId,
        coverImage: nextCoverImage,
        coverImageFileId: nextCoverImageFileId,
        tagline: nextTagline,
        heroHeadline: nextHeroHeadline,
        highlightEyebrow: nextHighlightEyebrow,
        highlightTitle: nextHighlightTitle,
        highlightSubtitle: nextHighlightSubtitle,
        aboutHeading: nextAboutHeading,
        aboutImage: nextAboutImage,
        aboutImageFileId: nextAboutImageFileId,
        aboutVideoUrl: nextAboutVideoUrl,
        highlights: nextHighlights,
        description: nextDescription,
        diningInfo: nextDiningInfo,
        accommodationInfo: nextAccommodationInfo,
        amenities: nextAmenities,
        amenitiesBgImage: nextAmenitiesBgImage,
        amenitiesBgImageFileId: nextAmenitiesBgImageFileId,
        accommodationCards: nextAccommodationCards,
        galleryImages: nextGalleryImages,
        locationMapImage: nextLocationMapImage,
        locationMapImageFileId: nextLocationMapImageFileId,
        nearbyDestinations: nextNearbyDestinations,
        brandTheme: nextBrandTheme,
        address: nextAddress,
        city: nextCity,
        state: nextState,
        pincode: nextPincode,
        publicPhone: nextPublicPhone,
        publicEmail: nextPublicEmail,
        googleMapsUrl: nextGoogleMapsUrl,
        website: nextWebsite,
      })
    );
    setConflictMessage(null);
    setLoadError(null);
  };

  const currentSnapshot = toCanonicalSnapshot({
    logo,
    logoFileId,
    coverImage,
    coverImageFileId,
    tagline,
    heroHeadline,
    highlightEyebrow,
    highlightTitle,
    highlightSubtitle,
    aboutHeading,
    aboutImage,
    aboutImageFileId,
    aboutVideoUrl,
    highlights,
    description,
    diningInfo,
    accommodationInfo,
    amenities,
    amenitiesBgImage,
    amenitiesBgImageFileId,
    accommodationCards,
    galleryImages,
    locationMapImage,
    locationMapImageFileId,
    nearbyDestinations,
    brandTheme,
    address,
    city,
    state,
    pincode,
    publicPhone,
    publicEmail,
    googleMapsUrl,
    website,
  });

  const buildChangedPatch = (): OwnerProfileUpdatePayload => {
    const patch: OwnerProfileUpdatePayload = {};
    if (!savedSnapshot) return patch;
    const keys = Object.keys(currentSnapshot) as Array<keyof CanonicalFormSnapshot>;
    for (const key of keys) {
      if (isWardenOnly && (key === 'logo' || key === 'logoFileId')) continue;
      if (JSON.stringify(currentSnapshot[key]) !== JSON.stringify(savedSnapshot[key])) {
        (patch as Record<string, unknown>)[key] = currentSnapshot[key];
      }
    }
    return patch;
  };

  const changedPatch = buildChangedPatch();
  const isDirty = savedSnapshot !== null && Object.keys(changedPatch).length > 0;

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleDiscard = () => {
    if (!payload) return;
    hydrateForm(payload);
    toast.info('Unsaved changes discarded.');
  };

  const fetchProfile = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const data = await publicIdentityService.getOwnerProfile();
      hydrateForm(data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to load hostel public profile';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRefresh = async () => {
    if (isDirty && !window.confirm('You have unsaved changes. Reload the latest saved profile and discard them?')) {
      return;
    }
    await fetchProfile();
  };

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const uploadSingleAsset = async (
    file: File | undefined,
    slotKey: string,
    category: 'ORGANIZATION_LOGO' | 'ORGANIZATION_COVER' | 'ORGANIZATION_GALLERY',
    onSuccess: (url: string, fileId: string) => void
  ) => {
    if (!file || !payload) return;
    try {
      setUploadingKey(slotKey);
      setUploadProgress(0);
      const uploaded = await uploadMedia(file, {
        category,
        resourceId: payload.organizationId,
        onProgress: (percent) => setUploadProgress(percent),
      });
      onSuccess(uploaded.url, uploaded.fileId);
      toast.success('Image uploaded — click Save Changes to apply.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingKey(null);
      setUploadProgress(null);
    }
  };

  const handleUploadGallery = async (files: File[] | null) => {
    if (!files || files.length === 0 || !payload) return;
    const remainingSlots = Math.max(0, 8 - galleryImages.length);
    if (remainingSlots === 0) {
      toast.info('Maximum 8 gallery photos allowed.');
      return;
    }
    const batch = files.slice(0, remainingSlots);
    try {
      setUploadingKey('GALLERY');
      setUploadProgress(0);
      const uploadedList: PublicGalleryImage[] = [];
      for (const file of batch) {
        const res = await uploadMedia(file, {
          category: 'ORGANIZATION_GALLERY',
          resourceId: payload.organizationId,
          onProgress: (percent) => setUploadProgress(percent),
        });
        uploadedList.push({ url: res.url, fileId: res.fileId, caption: '' });
      }
      setGalleryImages((prev) => [...prev, ...uploadedList].slice(0, 8));
      toast.success(`Uploaded ${uploadedList.length} photo(s) — click Save Changes to apply.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gallery upload failed');
    } finally {
      setUploadingKey(null);
      setUploadProgress(null);
    }
  };

  const handleSave = async () => {
    if (!payload) return;

    const patch = buildChangedPatch();
    if (Object.keys(patch).length === 0) {
      toast.info('No changes to save.');
      return;
    }

    if (patch.highlights && highlights.some((h) => !h.title.trim())) {
      toast.error('Please add a title to every highlight row or remove empty rows before saving.');
      setActiveTab('identity');
      return;
    }
    if (patch.accommodationCards && accommodationCards.some((c) => !c.title.trim())) {
      toast.error('Please add a title to every accommodation card or remove empty cards before saving.');
      setActiveTab('spaces');
      return;
    }
    if (patch.nearbyDestinations && nearbyDestinations.some((n) => !n.label.trim())) {
      toast.error('Please add a place name to every nearby destination or remove empty rows before saving.');
      setActiveTab('location');
      return;
    }

    if (payload.publicProfileVersion !== undefined) {
      patch.expectedVersion = payload.publicProfileVersion;
    }

    try {
      setSaving(true);
      const res = await publicIdentityService.updateOwnerProfile(patch);
      hydrateForm(res.data);
      void refetchBranches?.();
      toast.success(res.message);
    } catch (err: unknown) {
      const response = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
      const msg = response?.data?.message || 'Could not save hostel profile';
      if (response?.status === 409 && response?.data?.code === 'PROFILE_CONFLICT') {
        setConflictMessage(msg);
      }
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!payload?.canonicalUrl) return;
    try {
      await navigator.clipboard.writeText(payload.canonicalUrl);
      toast.success('Public URL copied!');
    } catch {
      toast.error('Could not copy URL');
    }
  };

  if (loading && !payload) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading your hostel public page...</span>
      </div>
    );
  }

  if (!payload) {
    return (
      <Card className="max-w-lg mx-auto mt-8 border-red-500/30 bg-card/90">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2 text-red-300">
            <AlertTriangle className="w-4 h-4" />
            Unable to load hostel profile
          </CardTitle>
          <CardDescription className="text-xs">
            {loadError || 'Something went wrong while loading the hostel public profile.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void fetchProfile()} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const statusMeta = PUBLIC_PROFILE_STATUS_META[payload.publicProfileStatus];
  const isPublished = payload.publicProfileStatus === 'PUBLISHED';

  const livePreviewIdentity = {
    ...payload.publicPreview,
    logo: logo || null,
    coverImage: coverImage || null,
    tagline: tagline || null,
    heroHeadline: heroHeadline || null,
    heroHighlight: highlightTitle.trim()
      ? {
          eyebrow: highlightEyebrow.trim(),
          title: highlightTitle.trim(),
          subtitle: highlightSubtitle.trim(),
        }
      : null,
    aboutHeading: aboutHeading || null,
    aboutImage: aboutImage || null,
    aboutVideoUrl: aboutVideoUrl || null,
    highlights: highlights.filter((h) => h.title.trim().length > 0),
    description: description || null,
    amenities,
    amenitiesBgImage: amenitiesBgImage || null,
    accommodationCards: accommodationCards.filter((c) => c.title.trim().length > 0),
    galleryImages,
    diningInfo: diningInfo || null,
    accommodationInfo: accommodationInfo || null,
    locationMapImage: locationMapImage || null,
    nearbyDestinations: nearbyDestinations.filter((n) => n.label.trim().length > 0),
    brandTheme,
    address: address || null,
    city: city || null,
    state: state || null,
    pincode: pincode || null,
    publicPhone: publicPhone || null,
    publicEmail: publicEmail || null,
    googleMapsUrl: googleMapsUrl || null,
    website: website || null,
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      {/* Header & Publication Status */}
      <Card className="border-primary/30 bg-card/90">
        <CardHeader className="pb-4 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <HostelBrandLogo logo={logo || payload.publicPreview.logo} name={payload.name} size="lg" />
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-lg sm:text-xl font-bold">
                    Hostel Public Page
                  </CardTitle>
                  <Badge variant="outline" className={`text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </Badge>
                  {payload.hasPendingChanges && (
                    <Badge variant="outline" className="text-[11px] font-semibold bg-amber-500/15 text-amber-300 border-amber-500/35">
                      Pending Approval
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs sm:text-sm">
                  Design your public hostel page at{' '}
                  <span className="font-mono text-purple-300 break-all">{payload.canonicalUrl}</span>.
                  Super Admin approves and publishes updates.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isDirty && (
                <Badge variant="outline" className="text-[11px] font-semibold bg-amber-500/15 text-amber-300 border-amber-500/35">
                  Unsaved changes
                </Badge>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => void handleRefresh()} disabled={loading || saving} className="gap-1.5 min-h-[40px] sm:min-h-9">
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {isDirty && (
                <Button type="button" variant="outline" size="sm" onClick={handleDiscard} disabled={saving} className="gap-1.5 min-h-[40px] sm:min-h-9">
                  <Undo2 className="w-3.5 h-3.5" />
                  Discard
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={handleCopyUrl} className="gap-1.5 min-h-[40px] sm:min-h-9">
                <Copy className="w-3.5 h-3.5" />
                Copy Link
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setQrOpen(true)} className="gap-1.5 min-h-[40px] sm:min-h-9">
                <QrCode className="w-3.5 h-3.5" />
                QR Code
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setPreviewOpen(true)} className="gap-1.5 min-h-[40px] sm:min-h-9">
                <Eye className="w-3.5 h-3.5" />
                Preview
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving || uploadingKey !== null}
                onClick={() => void handleSave()}
                className="bg-primary hover:bg-primary/90 gap-1.5 min-h-[40px] sm:min-h-9"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {conflictMessage && (
            <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                <span>{conflictMessage}</span>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => void fetchProfile()} className="gap-1.5 shrink-0 border-red-400/40 text-red-200 hover:bg-red-500/15">
                <RefreshCw className="w-3.5 h-3.5" />
                Reload Latest
              </Button>
            </div>
          )}

          {isPublished && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>
                {payload.hasPendingChanges
                  ? 'You have edits awaiting Super Admin approval. Visitors continue seeing the previously approved version until approved.'
                  : 'This page is currently live. Any edits you save will be queued for Super Admin approval without disturbing the live page.'}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                Required Completion ({payload.completion.completedCount} of {payload.completion.totalRequired})
              </span>
              <span className="font-bold text-purple-300 tabular-nums">{payload.completion.percentage}%</span>
            </div>
            <Progress
              value={payload.completion.percentage}
              aria-label="Hostel profile completion percentage"
              className="h-2.5 bg-secondary"
              indicatorClassName={payload.completion.isReady ? 'bg-emerald-400' : 'bg-primary'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
            {payload.completion.requiredChecks.map((check) => {
              const isEditableSection =
                check.section === 'identity' ||
                check.section === 'contact' ||
                check.section === 'location';
              if (isEditableSection) {
                return (
                  <button
                    key={check.key}
                    type="button"
                    onClick={() => setActiveTab(mapSectionToTab(check.section))}
                    className={`rounded-lg border px-2.5 py-2 flex items-center gap-2 text-left transition-colors hover:brightness-110 ${
                      check.completed
                        ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
                        : 'border-amber-500/25 bg-amber-500/5 text-amber-200'
                    }`}
                  >
                    {check.completed ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <Circle className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{check.label}</span>
                  </button>
                );
              }
              return (
                <div
                  key={check.key}
                  className={`rounded-lg border px-2.5 py-2 flex items-center gap-2 ${
                    check.completed
                      ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
                      : 'border-amber-500/25 bg-amber-500/5 text-amber-200'
                  }`}
                >
                  {check.completed ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <Circle className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{check.label}</span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Pre-filled Onboarding Info (Read-only) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Globe className="w-4 h-4 text-purple-300" />
            Pre-filled From Super Admin Onboarding
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-secondary/40 border border-border/60 p-3">
            <span className="text-muted-foreground block mb-0.5">Official Hostel Name</span>
            <span className="font-semibold text-foreground">{payload.onboardingSnapshot.name}</span>
          </div>
          <div className="rounded-lg bg-secondary/40 border border-border/60 p-3">
            <span className="text-muted-foreground block mb-0.5">Assigned Short URL</span>
            <span className="font-mono font-semibold text-purple-300">/{payload.onboardingSnapshot.slug}</span>
          </div>
          <div className="rounded-lg bg-secondary/40 border border-border/60 p-3">
            <span className="text-muted-foreground block mb-0.5">Location</span>
            <span className="font-medium text-foreground">
              {[
                payload.onboardingSnapshot.address,
                payload.onboardingSnapshot.city,
                payload.onboardingSnapshot.state,
                payload.onboardingSnapshot.pincode,
              ]
                .filter(Boolean)
                .join(', ') || 'Pending'}
            </span>
          </div>
          <div className="rounded-lg bg-secondary/40 border border-border/60 p-3">
            <span className="text-muted-foreground block mb-0.5">Branch Setup</span>
            <span className="font-medium text-foreground tabular-nums">
              {payload.onboardingSnapshot.branchCount || 1} branch(es) · {payload.onboardingSnapshot.totalRooms} rooms
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Sectioned Editor Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-full justify-start overflow-x-auto flex-nowrap">
          <TabsTrigger value="identity">Hero &amp; About</TabsTrigger>
          <TabsTrigger value="spaces">Spaces &amp; Gallery</TabsTrigger>
          <TabsTrigger value="facilities">Facilities</TabsTrigger>
          <TabsTrigger value="location">Location &amp; Contact</TabsTrigger>
          <TabsTrigger value="theme">Brand Colors</TabsTrigger>
        </TabsList>

        {/* TAB 1: Hero & About */}
        <TabsContent value="identity" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Branding Images &amp; Hero</CardTitle>
              <CardDescription className="text-xs">
                Optional media uses tasteful fallbacks if left blank. JPG, PNG, or WebP (max 2 MB logo, 5 MB photos).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Label className="text-xs font-semibold">Hostel Logo</Label>
                    {isWardenOnly && (
                      <Badge variant="outline" className="text-[10px] gap-1 py-0 px-1.5 text-muted-foreground">
                        <Lock className="w-2.5 h-2.5" />
                        Admin only
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <HostelBrandLogo logo={logo || null} name={payload.name} size="lg" />
                    {isWardenOnly ? (
                      <p className="text-[11px] text-muted-foreground">
                        Official hostel logo is managed by Hostel Admin.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-2 text-xs font-medium cursor-pointer">
                          {uploadingKey === 'LOGO' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{uploadingKey === 'LOGO' && uploadProgress !== null ? `${uploadProgress}%` : logo ? 'Replace' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void uploadSingleAsset(file, 'LOGO', 'ORGANIZATION_LOGO', (url, fileId) => {
                                setLogo(url);
                                setLogoFileId(fileId);
                              });
                            }}
                          />
                        </label>
                        {logo && (
                          <button type="button" onClick={() => { setLogo(''); setLogoFileId(''); }} className="text-[11px] text-red-400 text-left hover:underline">
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Hero Cover Photo</Label>
                  <div className="h-20 rounded-xl border border-border bg-secondary/40 overflow-hidden flex items-center justify-center">
                    {coverImage ? <img src={coverImage} alt="Hero cover" className="w-full h-full object-cover" /> : <span className="text-[11px] text-muted-foreground">16:9 wide photo</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-1.5 text-xs font-medium cursor-pointer">
                      {uploadingKey === 'COVER' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingKey === 'COVER' && uploadProgress !== null ? `${uploadProgress}%` : coverImage ? 'Replace' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void uploadSingleAsset(file, 'COVER', 'ORGANIZATION_COVER', (url, fileId) => {
                            setCoverImage(url);
                            setCoverImageFileId(fileId);
                          });
                        }}
                      />
                    </label>
                    {coverImage && (
                      <button type="button" onClick={() => { setCoverImage(''); setCoverImageFileId(''); }} className="text-[11px] text-red-400 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">About Section Photo</Label>
                  <div className="h-20 rounded-xl border border-border bg-secondary/40 overflow-hidden flex items-center justify-center">
                    {aboutImage ? <img src={aboutImage} alt="About section" className="w-full h-full object-cover" /> : <span className="text-[11px] text-muted-foreground">4:3 editorial photo</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-1.5 text-xs font-medium cursor-pointer">
                      {uploadingKey === 'ABOUT' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingKey === 'ABOUT' && uploadProgress !== null ? `${uploadProgress}%` : aboutImage ? 'Replace' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void uploadSingleAsset(file, 'ABOUT', 'ORGANIZATION_GALLERY', (url, fileId) => {
                            setAboutImage(url);
                            setAboutImageFileId(fileId);
                          });
                        }}
                      />
                    </label>
                    {aboutImage && (
                      <button type="button" onClick={() => { setAboutImage(''); setAboutImageFileId(''); }} className="text-[11px] text-red-400 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="hi-hero-headline" className="text-xs font-semibold">Hero Headline (Optional)</Label>
                  <Input id="hi-hero-headline" value={heroHeadline} onChange={(e) => setHeroHeadline(e.target.value)} maxLength={140} placeholder="e.g., Calm Living. Built for Students." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hi-tagline" className="text-xs font-semibold">Hostel Tagline (Optional)</Label>
                  <Input id="hi-tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={160} placeholder="e.g., Safe, modern student living near campuses" />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-secondary/25 p-4 space-y-3">
                <p className="text-xs font-semibold text-foreground">Hero Highlight Card (Optional)</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Input value={highlightEyebrow} onChange={(e) => setHighlightEyebrow(e.target.value)} maxLength={40} placeholder="Eyebrow (e.g., ADMISSIONS OPEN)" />
                  <Input value={highlightTitle} onChange={(e) => setHighlightTitle(e.target.value)} maxLength={60} placeholder="Title (e.g., 2026 Batch)" />
                  <Input value={highlightSubtitle} onChange={(e) => setHighlightSubtitle(e.target.value)} maxLength={160} placeholder="Short note (optional)" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">About Hostel &amp; Highlights</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="hi-about-heading" className="text-xs font-semibold">About Heading (Optional)</Label>
                  <Input id="hi-about-heading" value={aboutHeading} onChange={(e) => setAboutHeading(e.target.value)} maxLength={120} placeholder="e.g., A Thoughtful Home Away From Home" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hi-about-video" className="text-xs font-semibold">Hostel Tour Video URL (Optional)</Label>
                  <Input id="hi-about-video" type="url" value={aboutVideoUrl} onChange={(e) => setAboutVideoUrl(e.target.value)} placeholder="https://youtube.com/watch?v=... or Vimeo/MP4" />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="hi-description" className="text-xs font-semibold">
                  Public Hostel Description <span className="text-red-400">*</span>
                </Label>
                <Textarea id="hi-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={4} placeholder="Describe your hostel's atmosphere, safety, study environment, and daily student experience (min 20 characters)..." />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="hi-dining" className="text-xs font-semibold">Dining / Meal Information (Optional)</Label>
                  <Textarea id="hi-dining" value={diningInfo} onChange={(e) => setDiningInfo(e.target.value)} maxLength={600} rows={2} placeholder="Fresh vegetarian meals served daily..." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hi-accom-info" className="text-xs font-semibold">Accommodation Note (Optional)</Label>
                  <Textarea id="hi-accom-info" value={accommodationInfo} onChange={(e) => setAccommodationInfo(e.target.value)} maxLength={600} rows={2} placeholder="Single, twin & triple sharing rooms..." />
                </div>
              </div>

              {/* Highlights (up to 4) */}
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">Key Highlights (Up to 4)</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={highlights.length >= 4}
                    onClick={() => setHighlights((prev) => [...prev, { icon: 'shield', title: '', subtitle: '' }])}
                    className="gap-1 text-xs h-8"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Highlight
                  </Button>
                </div>
                {highlights.map((h, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-3">
                      <Select value={h.icon} onValueChange={(v) => setHighlights((prev) => prev.map((it, i) => (i === idx ? { ...it, icon: v } : it)))}>
                        <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {HIGHLIGHT_ICONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Input className="sm:col-span-4 h-9 text-xs" placeholder="Title (e.g., Safe Campus)" value={h.title} maxLength={60} onChange={(e) => setHighlights((prev) => prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)))} />
                    <Input className="sm:col-span-4 h-9 text-xs" placeholder="Subtitle (optional)" value={h.subtitle} maxLength={120} onChange={(e) => setHighlights((prev) => prev.map((it, i) => (i === idx ? { ...it, subtitle: e.target.value } : it)))} />
                    <Button type="button" size="icon" variant="ghost" aria-label="Remove highlight" onClick={() => setHighlights((prev) => prev.filter((_, i) => i !== idx))} className="sm:col-span-1 h-9 w-9 text-red-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: Accommodation Cards & Gallery */}
        <TabsContent value="spaces" className="space-y-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold">Accommodation &amp; Space Cards</CardTitle>
                <CardDescription className="text-xs">Showcase room types, dining hall, study zones, and lounges (up to 9 cards, hidden when empty).</CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={accommodationCards.length >= 9}
                onClick={() =>
                  setAccommodationCards((prev) => [
                    ...prev,
                    { title: '', category: 'Rooms', description: '', sharingLabel: '', imageUrl: null, imageFileId: '' },
                  ])
                }
                className="gap-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Space Card
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {accommodationCards.length === 0 ? (
                <p className="text-xs text-muted-foreground">No accommodation cards added yet. The section stays hidden publicly until you add one.</p>
              ) : (
                accommodationCards.map((card, idx) => (
                  <div key={idx} className="rounded-xl border border-border bg-secondary/20 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-4">
                      <div className="w-full sm:w-40 shrink-0 space-y-2">
                        <div className="aspect-[4/3] rounded-lg border border-border bg-secondary/40 overflow-hidden flex items-center justify-center">
                          {card.imageUrl ? <img src={card.imageUrl} alt={card.title || 'Space'} className="w-full h-full object-cover" /> : <span className="text-[11px] text-muted-foreground">No photo</span>}
                        </div>
                        <label className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-secondary/60 hover:bg-secondary px-2 py-1.5 text-[11px] font-medium cursor-pointer">
                          {uploadingKey === `SPACE_${idx}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                          <span>{uploadingKey === `SPACE_${idx}` && uploadProgress !== null ? `${uploadProgress}%` : card.imageUrl ? 'Replace' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void uploadSingleAsset(file, `SPACE_${idx}`, 'ORGANIZATION_GALLERY', (url, fileId) => {
                                setAccommodationCards((prev) => prev.map((it, i) => (i === idx ? { ...it, imageUrl: url, imageFileId: fileId } : it)));
                              });
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex-1 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <Input placeholder="Title (e.g., Twin Sharing Room)" value={card.title} maxLength={80} onChange={(e) => setAccommodationCards((prev) => prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)))} />
                          <Input placeholder="Category (e.g., Rooms, Dining)" value={card.category} maxLength={40} onChange={(e) => setAccommodationCards((prev) => prev.map((it, i) => (i === idx ? { ...it, category: e.target.value } : it)))} />
                          <Input placeholder="Sharing label (optional)" value={card.sharingLabel} maxLength={50} onChange={(e) => setAccommodationCards((prev) => prev.map((it, i) => (i === idx ? { ...it, sharingLabel: e.target.value } : it)))} />
                        </div>
                        <Textarea rows={2} placeholder="Short description..." value={card.description} maxLength={320} onChange={(e) => setAccommodationCards((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))} />
                        <div className="flex justify-end">
                          <Button type="button" size="sm" variant="ghost" onClick={() => setAccommodationCards((prev) => prev.filter((_, i) => i !== idx))} className="text-red-400 text-xs gap-1 h-8">
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove Card
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold">Photo Gallery (Up to 8)</CardTitle>
                <CardDescription className="text-xs">Additional campus, dining, and common-space photos.</CardDescription>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-2 text-xs font-medium cursor-pointer">
                {uploadingKey === 'GALLERY' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                <span>{uploadingKey === 'GALLERY' && uploadProgress !== null ? `${uploadProgress}%` : 'Add Photos'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { const picked = e.target.files ? Array.from(e.target.files) : null; e.target.value = ''; void handleUploadGallery(picked); }} />
              </label>
            </CardHeader>
            <CardContent>
              {galleryImages.length === 0 ? (
                <p className="text-xs text-muted-foreground">No additional photos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {galleryImages.map((img, idx) => (
                    <div key={`${img.url}-${idx}`} className="rounded-xl border border-border overflow-hidden bg-secondary/30">
                      <div className="relative aspect-[4/3]">
                        <img src={img.url} alt={img.caption || `Gallery photo ${idx + 1}`} className="w-full h-full object-cover" />
                        <button type="button" aria-label={`Remove photo ${idx + 1}`} onClick={() => setGalleryImages((prev) => prev.filter((_, i) => i !== idx))} className="absolute right-1.5 top-1.5 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <Input value={img.caption || ''} placeholder="Caption (optional)" onChange={(e) => setGalleryImages((prev) => prev.map((it, i) => (i === idx ? { ...it, caption: e.target.value } : it)))} className="rounded-none border-0 border-t border-border/60 text-[11px] h-8 bg-transparent" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Facilities */}
        <TabsContent value="facilities" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Facilities &amp; Amenities</CardTitle>
              <CardDescription className="text-xs">Select only amenities genuinely available at your hostel.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-2">
                {STANDARD_AMENITIES.map((item) => {
                  const selected = amenities.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAmenities((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]))}
                      className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors min-h-[36px] ${
                        selected ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary/50 text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {formatAmenityLabel(item)}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-3 border-t border-border/60">
                <Label className="text-xs font-semibold">Amenities Background Photo (Optional)</Label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <div className="w-48 h-24 rounded-xl border border-border bg-secondary/40 overflow-hidden flex items-center justify-center shrink-0">
                    {amenitiesBgImage ? <img src={amenitiesBgImage} alt="Amenities background" className="w-full h-full object-cover" /> : <span className="text-[11px] text-muted-foreground text-center px-2">Falls back to cover photo</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-2 text-xs font-medium cursor-pointer">
                      {uploadingKey === 'AMENITIES_BG' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingKey === 'AMENITIES_BG' && uploadProgress !== null ? `${uploadProgress}%` : amenitiesBgImage ? 'Replace Photo' : 'Upload Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void uploadSingleAsset(file, 'AMENITIES_BG', 'ORGANIZATION_COVER', (url, fileId) => {
                            setAmenitiesBgImage(url);
                            setAmenitiesBgImageFileId(fileId);
                          });
                        }}
                      />
                    </label>
                    {amenitiesBgImage && (
                      <button type="button" onClick={() => { setAmenitiesBgImage(''); setAmenitiesBgImageFileId(''); }} className="text-xs text-red-400 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Location & Public Contact */}
        <TabsContent value="location" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                Public Location &amp; Address
              </CardTitle>
              <CardDescription className="text-xs">
                Pre-filled from Super Admin onboarding and editable by your hostel. City and state fulfill the required location check (100%); adding a street address and pincode is optional and recommended for exact map pins and directions.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="hi-address" className="text-xs font-semibold">
                  Public Street Address <span className="text-muted-foreground font-normal">(Optional)</span>
                </Label>
                <Input
                  id="hi-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  maxLength={240}
                  placeholder="e.g., Plot 14, MP Nagar Zone II, Near DB Mall"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hi-city" className="text-xs font-semibold">
                  City <span className="text-red-400">*</span>
                </Label>
                <Input
                  id="hi-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  maxLength={80}
                  placeholder="e.g., Bhopal"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="hi-state" className="text-xs font-semibold">
                    State <span className="text-red-400">*</span>
                  </Label>
                  <Input
                    id="hi-state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    maxLength={80}
                    placeholder="e.g., Madhya Pradesh"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hi-pincode" className="text-xs font-semibold">Pincode</Label>
                  <Input
                    id="hi-pincode"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/[^\d\s-]/g, ''))}
                    maxLength={12}
                    placeholder="e.g., 462011"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                Public Contact Details <span className="text-red-400">*</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Provide at least one public phone number or email address. Private admin credentials are never shown.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="hi-public-phone" className="text-xs font-semibold">Public Reception Phone</Label>
                <Input id="hi-public-phone" value={publicPhone} onChange={(e) => setPublicPhone(e.target.value)} placeholder="+91 98765 43210" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hi-public-email" className="text-xs font-semibold">Public Contact Email</Label>
                <Input id="hi-public-email" type="email" value={publicEmail} onChange={(e) => setPublicEmail(e.target.value)} placeholder="info@yourhostel.in" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hi-maps-url" className="text-xs font-semibold">Google Maps Link (Optional)</Label>
                <Input id="hi-maps-url" type="url" value={googleMapsUrl} onChange={(e) => setGoogleMapsUrl(e.target.value)} placeholder="https://maps.google.com/..." />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hi-website" className="text-xs font-semibold">Website Link (Optional)</Label>
                <Input id="hi-website" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourhostel.in" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold">Nearby Destinations &amp; Location Map</CardTitle>
                <CardDescription className="text-xs">Only add real landmarks and distances you confirm yourself.</CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={nearbyDestinations.length >= 12}
                onClick={() => setNearbyDestinations((prev) => [...prev, { category: 'college', label: '', distance: '' }])}
                className="gap-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Destination
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {nearbyDestinations.map((dest, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-4">
                    <Select value={dest.category} onValueChange={(v) => setNearbyDestinations((prev) => prev.map((it, i) => (i === idx ? { ...it, category: v } : it)))}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {NEARBY_CATEGORIES.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input className="sm:col-span-4 h-9 text-xs" placeholder="Place name (e.g., Central Station)" value={dest.label} maxLength={80} onChange={(e) => setNearbyDestinations((prev) => prev.map((it, i) => (i === idx ? { ...it, label: e.target.value } : it)))} />
                  <Input className="sm:col-span-3 h-9 text-xs" placeholder="Distance (optional)" value={dest.distance} maxLength={40} onChange={(e) => setNearbyDestinations((prev) => prev.map((it, i) => (i === idx ? { ...it, distance: e.target.value } : it)))} />
                  <Button type="button" size="icon" variant="ghost" aria-label="Remove destination" onClick={() => setNearbyDestinations((prev) => prev.filter((_, i) => i !== idx))} className="sm:col-span-1 h-9 w-9 text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}

              <div className="space-y-2 pt-3 border-t border-border/60">
                <Label className="text-xs font-semibold">Custom Location Map / Layout Image (Optional)</Label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <div className="w-48 h-24 rounded-xl border border-border bg-secondary/40 overflow-hidden flex items-center justify-center shrink-0">
                    {locationMapImage ? <img src={locationMapImage} alt="Location map" className="w-full h-full object-cover" /> : <span className="text-[11px] text-muted-foreground text-center px-2">Auto Google Maps embed</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-2 text-xs font-medium cursor-pointer">
                      {uploadingKey === 'LOCATION_MAP' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingKey === 'LOCATION_MAP' && uploadProgress !== null ? `${uploadProgress}%` : locationMapImage ? 'Replace Map' : 'Upload Map Image'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void uploadSingleAsset(file, 'LOCATION_MAP', 'ORGANIZATION_GALLERY', (url, fileId) => {
                            setLocationMapImage(url);
                            setLocationMapImageFileId(fileId);
                          });
                        }}
                      />
                    </label>
                    {locationMapImage && (
                      <button type="button" onClick={() => { setLocationMapImage(''); setLocationMapImageFileId(''); }} className="text-xs text-red-400 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: Brand Theme */}
        <TabsContent value="theme">
          <Card>
            <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-purple-300" />
                  Editorial Brand Colors (Optional)
                </CardTitle>
                <CardDescription className="text-xs">
                  Defaults to warm ivory, deep forest green, and muted champagne gold.
                </CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setBrandTheme({ ...DEFAULT_BRAND_THEME })} className="gap-1.5 text-xs">
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {([
                { key: 'primaryColor', label: 'Primary Color (Deep)' },
                { key: 'accentColor', label: 'Accent Color (Gold)' },
                { key: 'surfaceColor', label: 'Surface Color (Ivory)' },
              ] as const).map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <Label className="text-xs font-semibold">{field.label}</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={field.label}
                      value={brandTheme[field.key]}
                      onChange={(e) => setBrandTheme((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className="h-9 w-12 rounded border border-border bg-transparent cursor-pointer"
                    />
                    <Input
                      value={brandTheme[field.key]}
                      maxLength={7}
                      onChange={(e) => setBrandTheme((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className="font-mono text-xs h-9"
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Bottom Save Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)} className="min-h-[44px] gap-1.5">
          <Eye className="w-4 h-4" />
          Preview Editorial Page
        </Button>
        <Button type="button" disabled={saving || uploadingKey !== null} onClick={() => void handleSave()} className="min-h-[44px] bg-primary hover:bg-primary/90 gap-1.5 px-6">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
        </Button>
      </div>

      {/* Live Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto p-0 border-border">
          <DialogHeader className="sr-only">
            <DialogTitle>Preview {payload.name}</DialogTitle>
            <DialogDescription>Preview of your editorial hostel landing page</DialogDescription>
          </DialogHeader>
          <HostelIdentityView
            identity={livePreviewIdentity}
            isPreview
            previewBannerText={
              isPublished
                ? 'Draft Preview — Live visitors continue seeing the approved version until Super Admin approves your edits.'
                : 'Owner Preview — Save all required items so Super Admin can publish your page.'
            }
          />
        </DialogContent>
      </Dialog>

      {/* QR Share Dialog */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Share Your Hostel Link</DialogTitle>
            <DialogDescription>
              Print or share this QR code on admission messages, notices, and reception desks.
            </DialogDescription>
          </DialogHeader>
          <QrCodeCard url={payload.canonicalUrl} hostelName={payload.name} slug={payload.slug} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
