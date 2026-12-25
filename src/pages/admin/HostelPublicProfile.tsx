import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  Eye,
  Globe,
  ImagePlus,
  Loader2,
  QrCode,
  Save,
  Trash2,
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
import { Textarea } from '@/components/ui/textarea';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';
import { QrCodeCard } from '@/components/common/QrCodeCard';
import { HostelIdentityView } from '@/components/hostel-identity/HostelIdentityView';
import {
  PUBLIC_PROFILE_STATUS_META,
  publicIdentityService,
  type CombinedHostelIdentityPayload,
  type PublicGalleryImage,
} from '@/services/api/publicIdentity.service';
import { uploadMedia } from '@/utils/uploadService';

const STANDARD_AMENITIES = [
  'WIFI',
  'MESS_FOOD',
  'AC_ROOMS',
  'LAUNDRY',
  'CCTV_SECURITY',
  'BIOMETRIC_ENTRY',
  'POWER_BACKUP',
  'GYM',
  'STUDY_ROOM',
  'PARKING',
  'HOUSEKEEPING',
  'RO_WATER',
  'HOT_WATER',
  'LIFT',
] as const;

function formatAmenity(item: string): string {
  return item
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function HostelPublicProfile() {
  const [payload, setPayload] = useState<CombinedHostelIdentityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  // Editable Owner Fields
  const [logo, setLogo] = useState('');
  const [logoFileId, setLogoFileId] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [coverImageFileId, setCoverImageFileId] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [amenities, setAmenities] = useState<string[]>([]);
  const [galleryImages, setGalleryImages] = useState<PublicGalleryImage[]>([]);
  const [diningInfo, setDiningInfo] = useState('');
  const [accommodationInfo, setAccommodationInfo] = useState('');
  const [publicPhone, setPublicPhone] = useState('');
  const [publicEmail, setPublicEmail] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [website, setWebsite] = useState('');

  const hydrateForm = (data: CombinedHostelIdentityPayload) => {
    setPayload(data);
    setLogo(data.editableFields.logo || '');
    setLogoFileId(data.editableFields.logoFileId || '');
    setCoverImage(data.editableFields.coverImage || '');
    setCoverImageFileId(data.editableFields.coverImageFileId || '');
    setTagline(data.editableFields.tagline || '');
    setDescription(data.editableFields.description || '');
    setAmenities(data.editableFields.amenities || []);
    setGalleryImages(data.editableFields.galleryImages || []);
    setDiningInfo(data.editableFields.diningInfo || '');
    setAccommodationInfo(data.editableFields.accommodationInfo || '');
    setPublicPhone(data.editableFields.publicPhone || '');
    setPublicEmail(data.editableFields.publicEmail || '');
    setGoogleMapsUrl(data.editableFields.googleMapsUrl || '');
    setWebsite(data.editableFields.website || '');
  };

  const fetchProfile = useCallback(async () => {
    try {
      setLoading(true);
      const data = await publicIdentityService.getOwnerProfile();
      hydrateForm(data);
    } catch {
      toast.error('Failed to load hostel public profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const handleToggleAmenity = (item: string) => {
    setAmenities((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleUploadSingle = async (
    file: File | undefined,
    category: 'ORGANIZATION_LOGO' | 'ORGANIZATION_COVER'
  ) => {
    if (!file || !payload) return;
    try {
      setUploadingKey(category);
      const uploaded = await uploadMedia(file, {
        category,
        resourceId: payload.organizationId,
      });
      if (category === 'ORGANIZATION_LOGO') {
        setLogo(uploaded.url);
        setLogoFileId(uploaded.fileId);
        toast.success('Logo uploaded — click Save Progress to apply.');
      } else {
        setCoverImage(uploaded.url);
        setCoverImageFileId(uploaded.fileId);
        toast.success('Cover image uploaded — click Save Progress to apply.');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleUploadGallery = async (files: FileList | null) => {
    if (!files || !payload) return;
    const remainingSlots = Math.max(0, 8 - galleryImages.length);
    if (remainingSlots === 0) {
      toast.info('Maximum 8 gallery photos allowed.');
      return;
    }

    const batch = Array.from(files).slice(0, remainingSlots);
    try {
      setUploadingKey('GALLERY');
      const uploadedList: PublicGalleryImage[] = [];
      for (const file of batch) {
        const res = await uploadMedia(file, {
          category: 'ORGANIZATION_GALLERY',
          resourceId: payload.organizationId,
        });
        uploadedList.push({ url: res.url, fileId: res.fileId, caption: '' });
      }
      setGalleryImages((prev) => [...prev, ...uploadedList].slice(0, 8));
      toast.success(`Uploaded ${uploadedList.length} photo(s) — click Save Progress to apply.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gallery upload failed');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      const res = await publicIdentityService.updateOwnerProfile({
        logo,
        logoFileId,
        coverImage,
        coverImageFileId,
        tagline,
        description,
        amenities,
        galleryImages,
        diningInfo,
        accommodationInfo,
        publicPhone,
        publicEmail,
        googleMapsUrl,
        website,
      });
      hydrateForm(res.data);
      toast.success(res.message);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not save hostel profile';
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

  if (loading || !payload) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading your hostel profile...</span>
      </div>
    );
  }

  const statusMeta = PUBLIC_PROFILE_STATUS_META[payload.publicProfileStatus];
  const livePreviewIdentity = {
    ...payload.publicPreview,
    logo: logo || null,
    coverImage: coverImage || null,
    tagline: tagline || null,
    description: description || null,
    amenities,
    galleryImages,
    diningInfo: diningInfo || null,
    accommodationInfo: accommodationInfo || null,
    publicPhone: publicPhone || null,
    publicEmail: publicEmail || null,
    googleMapsUrl: googleMapsUrl || null,
    website: website || null,
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      {/* Header & Public Link Card */}
      <Card className="border-primary/30 bg-card/90">
        <CardHeader className="pb-4 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <HostelBrandLogo logo={logo || payload.publicPreview.logo} name={payload.name} size="lg" />
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-lg sm:text-xl font-bold">
                    Complete Hostel Profile
                  </CardTitle>
                  <Badge variant="outline" className={`text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </Badge>
                </div>
                <CardDescription className="text-xs sm:text-sm">
                  Complete your public welcome page shown to students at{' '}
                  <span className="font-mono text-purple-300 break-all">{payload.canonicalUrl}</span>.
                  Super Admin manages your short URL and publication status.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                disabled={saving}
                onClick={() => void handleSave()}
                className="bg-primary hover:bg-primary/90 gap-1.5 min-h-[40px] sm:min-h-9"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{saving ? 'Saving...' : 'Save Progress'}</span>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                Completion Progress ({payload.completion.completedCount} of {payload.completion.totalRequired} required)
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {payload.completion.requiredChecks.map((check) => (
              <div
                key={check.key}
                className={`rounded-lg border px-2.5 py-2 flex items-center gap-2 ${
                  check.completed
                    ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
                    : 'border-amber-500/25 bg-amber-500/5 text-amber-200'
                }`}
              >
                {check.completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{check.label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Pre-filled Onboarding Info (Read-Only — zero re-entry!) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Globe className="w-4 h-4 text-purple-300" />
            Already Provided During Super Admin Onboarding
          </CardTitle>
          <CardDescription className="text-xs">
            These official details are pre-filled automatically from your organization record.
          </CardDescription>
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
              {[payload.onboardingSnapshot.city, payload.onboardingSnapshot.state].filter(Boolean).join(', ') || 'Pending'}
            </span>
          </div>
          <div className="rounded-lg bg-secondary/40 border border-border/60 p-3">
            <span className="text-muted-foreground block mb-0.5">Capacity</span>
            <span className="font-medium text-foreground tabular-nums">
              {payload.onboardingSnapshot.capacity} beds · {payload.onboardingSnapshot.totalRooms} rooms
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Branding Images (Required) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Branding Images</CardTitle>
          <CardDescription className="text-xs">
            Required for publishing your hostel welcome page. JPG, PNG, or WebP.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <Label className="text-xs font-semibold">
              Hostel Logo <span className="text-red-400">*</span>
            </Label>
            <div className="flex items-center gap-3">
              <HostelBrandLogo logo={logo || null} name={payload.name} size="lg" />
              <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3.5 py-2.5 text-xs font-medium cursor-pointer min-h-[40px]">
                {uploadingKey === 'ORGANIZATION_LOGO' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{logo ? 'Replace Logo' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleUploadSingle(e.target.files?.[0], 'ORGANIZATION_LOGO')}
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <Label className="text-xs font-semibold">
              Cover Image <span className="text-red-400">*</span>
            </Label>
            <div className="relative h-24 rounded-xl border border-border bg-secondary/40 overflow-hidden flex items-center justify-center">
              {coverImage ? (
                <img src={coverImage} alt="Hostel cover preview" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs text-muted-foreground">Recommended 16:9 wide hostel photo</span>
              )}
            </div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3.5 py-2.5 text-xs font-medium cursor-pointer min-h-[40px]">
              {uploadingKey === 'ORGANIZATION_COVER' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{coverImage ? 'Replace Cover Photo' : 'Upload Cover Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => void handleUploadSingle(e.target.files?.[0], 'ORGANIZATION_COVER')}
              />
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Identity & Description */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Introduction &amp; Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="hostel-tagline" className="text-xs font-semibold">
              Hostel Tagline <span className="text-red-400">*</span>
            </Label>
            <Input
              id="hostel-tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              maxLength={160}
              placeholder="e.g., Safe, modern student living near major campuses"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hostel-description" className="text-xs font-semibold">
              About / Description <span className="text-red-400">*</span>
            </Label>
            <Textarea
              id="hostel-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="Share what makes your hostel comfortable, safe, and welcoming for students (minimum 20 characters)..."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="dining-info" className="text-xs font-semibold">
                Dining / Meal Information <span className="text-muted-foreground font-normal">(Optional)</span>
              </Label>
              <Textarea
                id="dining-info"
                value={diningInfo}
                onChange={(e) => setDiningInfo(e.target.value)}
                maxLength={600}
                rows={3}
                placeholder="e.g., Fresh vegetarian breakfast, lunch, evening snacks & dinner daily."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accommodation-info" className="text-xs font-semibold">
                Accommodation Details <span className="text-muted-foreground font-normal">(Optional)</span>
              </Label>
              <Textarea
                id="accommodation-info"
                value={accommodationInfo}
                onChange={(e) => setAccommodationInfo(e.target.value)}
                maxLength={600}
                rows={3}
                placeholder="e.g., Single, twin, and triple sharing rooms with study desks and wardrobes."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Facilities & Amenities */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Facilities &amp; Amenities <span className="text-red-400">*</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Select only the amenities actually available at your hostel.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {STANDARD_AMENITIES.map((item) => {
              const selected = amenities.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleAmenity(item)}
                  className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors min-h-[36px] ${
                    selected
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-secondary/50 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {formatAmenity(item)}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Additional Photographs (Optional) */}
      <Card>
        <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-semibold">
              Photo Gallery <span className="text-muted-foreground text-xs font-normal">(Optional, up to 8)</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Showcase rooms, dining hall, study areas, and common spaces.
            </CardDescription>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-3 py-2 text-xs font-medium cursor-pointer">
            {uploadingKey === 'GALLERY' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
            <span>Add Photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => void handleUploadGallery(e.target.files)}
            />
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
                    <button
                      type="button"
                      aria-label={`Remove photo ${idx + 1}`}
                      onClick={() => setGalleryImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-1.5 top-1.5 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <Input
                    value={img.caption || ''}
                    placeholder="Caption (optional)"
                    onChange={(e) =>
                      setGalleryImages((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, caption: e.target.value } : item))
                      )
                    }
                    className="rounded-none border-0 border-t border-border/60 text-[11px] h-8 bg-transparent"
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Optional Public Contact Details */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Public Contact &amp; Links <span className="text-muted-foreground text-xs font-normal">(Optional)</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Only information entered here is shown publicly. Private admin accounts and KYC records are never exposed.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="public-phone" className="text-xs font-semibold">Public Reception Phone</Label>
            <Input
              id="public-phone"
              value={publicPhone}
              onChange={(e) => setPublicPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="public-email" className="text-xs font-semibold">Public Contact Email</Label>
            <Input
              id="public-email"
              type="email"
              value={publicEmail}
              onChange={(e) => setPublicEmail(e.target.value)}
              placeholder="info@yourhostel.in"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="google-maps-url" className="text-xs font-semibold">Google Maps Link</Label>
            <Input
              id="google-maps-url"
              type="url"
              value={googleMapsUrl}
              onChange={(e) => setGoogleMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="public-website" className="text-xs font-semibold">Website Link</Label>
            <Input
              id="public-website"
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yourhostel.in"
            />
          </div>
        </CardContent>
      </Card>

      {/* Bottom Save Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)} className="min-h-[44px] gap-1.5">
          <Eye className="w-4 h-4" />
          Preview Public Page
        </Button>
        <Button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="min-h-[44px] bg-primary hover:bg-primary/90 gap-1.5 px-6"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Save Progress'}</span>
        </Button>
      </div>

      {/* Live Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto p-0 border-white/15 bg-[#07070b]">
          <DialogHeader className="sr-only">
            <DialogTitle>Preview {payload.name}</DialogTitle>
            <DialogDescription>Preview of your public hostel welcome page</DialogDescription>
          </DialogHeader>
          <HostelIdentityView
            identity={livePreviewIdentity}
            isPreview={payload.publicProfileStatus !== 'PUBLISHED'}
            previewBannerText={
              payload.publicProfileStatus === 'PUBLISHED'
                ? 'Preview with unsaved changes — click Save Progress to update the live page.'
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
