import { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'react-toastify';
import {
  FileText,
  Upload,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  History,
  Eye,
  Edit3,
  Calendar,
  Clock,
  Loader2,
  Building2,
  Image as ImageIcon,
  PenTool,
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  RefreshCw,
  Sparkles,
  FileUp,
  Users,
} from 'lucide-react';
import {
  policyService,
  PolicyVersionItem,
  PolicySettingsResponse,
  PolicyStructuredSection,
  PolicyStructuredContent,
} from '@/services/api/policy.service';
import { PolicyDocumentViewer } from '@/components/policies/PolicyDocumentViewer';
import { getErrorMessage } from '@/utils/errorHandling';

interface AdminPolicyManagementProps {
  selectedHostel: string;
  selectedHostelId?: string | null;
  branchName?: string;
}

interface QueuedImagePage {
  id: string;
  file: File;
  previewUrl: string;
}

const ORDERED_CATEGORIES = [
  { key: 'TERMS_AND_CONDITIONS', label: 'Terms & Conditions', shortLabel: 'Terms & Conditions' },
  { key: 'HOSTEL_POLICIES', label: 'Hostel Policies', shortLabel: 'Policies' },
  { key: 'RULES_AND_REGULATIONS', label: 'Rules & Regulations', shortLabel: 'Rules & Regulations' },
] as const;

const createEmptySection = (index = 1): PolicyStructuredSection => ({
  heading: `Section ${index}`,
  subheading: '',
  paragraphs: [''],
  numberedPoints: [],
  bulletPoints: [],
  pageNumber: 1,
});

export function AdminPolicyManagement({
  selectedHostel,
  selectedHostelId,
  branchName,
}: AdminPolicyManagementProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PolicySettingsResponse | null>(null);
  const [activeTab, setActiveTab] = useState<string>('TERMS_AND_CONDITIONS');

  // Method 1: Upload Images + Gemini Extraction modal state
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imgCategory, setImgCategory] = useState<string>('TERMS_AND_CONDITIONS');
  const [imgTitle, setImgTitle] = useState('');
  const [imgVersionLabel, setImgVersionLabel] = useState('v1.0');
  const [imgEffectiveDate, setImgEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [imgScope, setImgScope] = useState<'ORG' | 'BRANCH'>('ORG');
  const [queuedImages, setQueuedImages] = useState<QueuedImagePage[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // Method 2: Manual Structured Editor modal state (also reused for Review/Edit Draft!)
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'CREATE_MANUAL' | 'EDIT_DRAFT'>('CREATE_MANUAL');
  const [editorVersion, setEditorVersion] = useState<PolicyVersionItem | null>(null);
  const [editorCategory, setEditorCategory] = useState<string>('TERMS_AND_CONDITIONS');
  const [editorScope, setEditorScope] = useState<'ORG' | 'BRANCH'>('ORG');
  const [editorTitle, setEditorTitle] = useState('');
  const [editorVersionLabel, setEditorVersionLabel] = useState('v1.0');
  const [editorEffectiveDate, setEditorEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [editorIntro, setEditorIntro] = useState('');
  const [editorNoticesText, setEditorNoticesText] = useState('');
  const [editorSections, setEditorSections] = useState<PolicyStructuredSection[]>([createEmptySection(1)]);
  const [editorRawText, setEditorRawText] = useState('');
  const [editorInputStyle, setEditorInputStyle] = useState<'STRUCTURED' | 'RAW'>('STRUCTURED');
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [reextracting, setReextracting] = useState(false);
  const [signedSourceUrls, setSignedSourceUrls] = useState<Record<number, string>>({});
  const [showOriginalAssets, setShowOriginalAssets] = useState(false);

  // Optional Legacy PDF Upload Modal State
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfCategory, setPdfCategory] = useState<string>('TERMS_AND_CONDITIONS');
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfVersionLabel, setPdfVersionLabel] = useState('v1.0');
  const [pdfEffectiveDate, setPdfEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [pdfScope, setPdfScope] = useState<'ORG' | 'BRANCH'>('ORG');
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Version History Modal
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyVersions, setHistoryVersions] = useState<PolicyVersionItem[]>([]);
  const [historyDocTitle, setHistoryDocTitle] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Preview Document Viewer Modal
  const [viewingDoc, setViewingDoc] = useState<PolicyVersionItem | null>(null);

  const targetHostelParam = selectedHostelId || selectedHostel;

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await policyService.getSettings(targetHostelParam || undefined);
      setData(res);
    } catch (err: unknown) {
      console.error('Failed to load policy settings:', err);
      toast.error('Failed to load document settings', { toastId: 'policy-load-error' });
    } finally {
      setLoading(false);
    }
  }, [targetHostelParam]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // Revoke object URLs on unmount/clear
  const clearQueuedImages = () => {
    queuedImages.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setQueuedImages([]);
  };

  const getNextVersionLabel = (category: string) => {
    const doc = data?.categories?.[category]?.document;
    const currentNum = doc?.currentPublishedVersionId?.versionNumber || doc?.draftVersionId?.versionNumber || 0;
    return `v${currentNum + 1}.0`;
  };

  // --- Image Upload Handlers (Method 1) ---
  const openImageUploadModal = (category: string) => {
    clearQueuedImages();
    const catInfo = data?.categories?.[category];
    setImgCategory(category);
    setImgTitle(catInfo?.defaultTitle || 'Hostel Document');
    setImgVersionLabel(getNextVersionLabel(category));
    setImgEffectiveDate(new Date().toISOString().split('T')[0]);
    setImgScope(catInfo?.isBranchOverride ? 'BRANCH' : 'ORG');
    setUploadProgress(0);
    setImageUploadError(null);
    setImageModalOpen(true);
  };

  const handleAddImageFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    const added: QueuedImagePage[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (!allowed.includes(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name)) {
        toast.error(`${f.name}: Only JPEG, PNG, and WebP images are supported.`);
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        toast.error(`${f.name}: Exceeds 5 MB per-image limit.`);
        continue;
      }
      if (queuedImages.length + added.length >= 10) {
        toast.error('Maximum 10 page images allowed per document extraction.');
        break;
      }
      added.push({
        id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        previewUrl: URL.createObjectURL(f),
      });
    }

    if (added.length > 0) {
      setQueuedImages((prev) => [...prev, ...added]);
      setImageUploadError(null);
    }
    e.target.value = '';
  };

  const moveImagePage = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= queuedImages.length) return;
    const copy = [...queuedImages];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    setQueuedImages(copy);
  };

  const removeImagePage = (id: string) => {
    setQueuedImages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleImageExtractionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (queuedImages.length === 0) {
      setImageUploadError('Please add at least one JPEG, PNG, or WebP document image.');
      return;
    }

    try {
      setUploadingImages(true);
      setImageUploadError(null);
      setUploadProgress(15);

      const formData = new FormData();
      queuedImages.forEach((p) => formData.append('images', p.file));
      formData.append('category', imgCategory);
      formData.append('title', imgTitle.trim());
      formData.append('versionLabel', imgVersionLabel.trim());
      formData.append('effectiveDate', imgEffectiveDate);
      formData.append('scope', imgScope);
      if (imgScope === 'BRANCH' && targetHostelParam) {
        formData.append('hostelId', targetHostelParam);
      }

      const res = await policyService.uploadImagesDraft(formData, (pct) => {
        setUploadProgress(Math.max(20, Math.min(90, pct)));
      });

      setUploadProgress(100);
      toast.success('Document images extracted by Gemini for review!');
      setImageModalOpen(false);
      clearQueuedImages();
      await fetchSettings();
      if (res?.version) {
        openReviewEditorModal(res.version);
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to extract document images. Please retry.');
      setImageUploadError(msg);
      toast.error(msg);
    } finally {
      setUploadingImages(false);
    }
  };

  // --- Manual Entry & Review/Edit Modal Handlers (Method 2 + Draft Review) ---
  const openManualCreateModal = (category: string) => {
    const catInfo = data?.categories?.[category];
    setEditorMode('CREATE_MANUAL');
    setEditorVersion(null);
    setEditorCategory(category);
    setEditorScope(catInfo?.isBranchOverride ? 'BRANCH' : 'ORG');
    setEditorTitle(catInfo?.defaultTitle || 'Hostel Document');
    setEditorVersionLabel(getNextVersionLabel(category));
    setEditorEffectiveDate(new Date().toISOString().split('T')[0]);
    setEditorIntro('');
    setEditorNoticesText('');
    setEditorSections([createEmptySection(1)]);
    setEditorRawText('');
    setEditorInputStyle('STRUCTURED');
    setSignedSourceUrls({});
    setShowOriginalAssets(false);
    setEditorModalOpen(true);
  };

  const populateEditorFromVersion = (version: PolicyVersionItem) => {
    setEditorVersion(version);
    setEditorCategory(version.category);
    setEditorTitle(version.title || '');
    setEditorVersionLabel(version.versionLabel || 'v1.0');
    setEditorEffectiveDate(
      version.effectiveDate
        ? new Date(version.effectiveDate).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0]
    );
    const sc = version.structuredContent;
    setEditorIntro(sc?.introduction || sc?.summary || '');
    setEditorNoticesText((sc?.importantNotices || []).join('\n'));
    if (sc?.sections && sc.sections.length > 0) {
      setEditorSections(
        sc.sections.map((s) => {
          const seen = new Set<string>();
          const norm = (t: string) =>
            String(t || '')
              .trim()
              .replace(/^(\d+(?:\.\d+)*[.)]\s+|[•\-*\u2022]+\s+)/i, '')
              .replace(/\s+/g, ' ')
              .toLowerCase();
          const clean = (arr?: string[]) =>
            (arr || []).filter((item) => {
              const k = norm(item);
              if (!k || seen.has(k)) return false;
              seen.add(k);
              return true;
            });

          const numberedPoints = clean(s.numberedPoints?.length ? s.numberedPoints : s.clauses);
          const bulletPoints = clean(s.bulletPoints);
          const paragraphs = clean(s.paragraphs);

          return {
            heading: s.heading || '',
            subheading: s.subheading || '',
            paragraphs,
            numberedPoints,
            bulletPoints,
            pageNumber: s.pageNumber || 1,
          };
        })
      );
      setEditorInputStyle('STRUCTURED');
    } else {
      setEditorSections([createEmptySection(1)]);
      setEditorInputStyle('RAW');
    }
    setEditorRawText(version.rawText || '');
  };

  const openReviewEditorModal = async (version: PolicyVersionItem) => {
    setEditorMode('EDIT_DRAFT');
    populateEditorFromVersion(version);
    setSignedSourceUrls({});
    setShowOriginalAssets(Boolean(version.originalAssetReferences?.length));
    setEditorModalOpen(true);

    if (version.originalAssetReferences && version.originalAssetReferences.length > 0) {
      const urls: Record<number, string> = {};
      await Promise.all(
        version.originalAssetReferences.map(async (a, idx) => {
          try {
            const url = await policyService.getSignedAssetUrl(a.endpointUrl);
            if (url) urls[idx] = url;
          } catch {
            // ignore
          }
        })
      );
      setSignedSourceUrls(urls);
    }
  };

  const buildStructuredPayload = (): PolicyStructuredContent => ({
    title: editorTitle.trim(),
    category: editorCategory,
    introduction: editorIntro.trim(),
    summary: editorIntro.trim(),
    importantNotices: editorNoticesText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    effectiveDate: editorEffectiveDate,
    sections: editorSections
      .map((s) => ({
        heading: s.heading.trim(),
        subheading: (s.subheading || '').trim(),
        paragraphs: (s.paragraphs || []).map((p) => p.trim()).filter(Boolean),
        numberedPoints: (s.numberedPoints || []).map((p) => p.trim()).filter(Boolean),
        bulletPoints: (s.bulletPoints || []).map((p) => p.trim()).filter(Boolean),
        clauses: [
          ...(s.numberedPoints || []).map((p) => p.trim()).filter(Boolean),
          ...(s.bulletPoints || []).map((p) => p.trim()).filter(Boolean),
        ],
        pageNumber: s.pageNumber || 1,
      }))
      .filter(
        (s) =>
          s.heading ||
          s.paragraphs.length > 0 ||
          s.numberedPoints.length > 0 ||
          s.bulletPoints.length > 0
      ),
  });

  const handleSaveEditorDraft = async (): Promise<PolicyVersionItem | null> => {
    try {
      setSavingDraft(true);
      const isStructured = editorInputStyle === 'STRUCTURED';
      const structuredContent = isStructured ? buildStructuredPayload() : undefined;

      if (editorMode === 'CREATE_MANUAL') {
        const res = await policyService.createManualDraft({
          category: editorCategory,
          title: editorTitle.trim(),
          versionLabel: editorVersionLabel.trim(),
          effectiveDate: editorEffectiveDate,
          scope: editorScope,
          hostelId: editorScope === 'BRANCH' ? targetHostelParam || undefined : undefined,
          structuredContent,
          rawText: !isStructured ? editorRawText : undefined,
        });
        toast.success('Manual document draft saved.');
        setEditorMode('EDIT_DRAFT');
        populateEditorFromVersion(res.version);
        await fetchSettings();
        return res.version;
      }

      if (!editorVersion) return null;
      const versionId = editorVersion.id || editorVersion._id || '';
      const updated = await policyService.updateDraft(versionId, {
        title: editorTitle.trim(),
        versionLabel: editorVersionLabel.trim(),
        effectiveDate: editorEffectiveDate,
        ...(isStructured ? { structuredContent } : { rawText: editorRawText }),
      });
      populateEditorFromVersion(updated);
      toast.success('Draft changes saved.');
      await fetchSettings();
      return updated;
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save draft.'));
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublishFromEditor = async () => {
    try {
      setPublishing(true);
      const saved = await handleSaveEditorDraft();
      const targetId = saved?.id || saved?._id || editorVersion?.id || editorVersion?._id;
      if (!targetId) return;

      await policyService.publishVersion(targetId);
      toast.success('Document version published! Students will review and accept the updated version.');
      setEditorModalOpen(false);
      await fetchSettings();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to publish document.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleReextract = async () => {
    if (!editorVersion) return;
    const targetId = editorVersion.id || editorVersion._id || '';
    try {
      setReextracting(true);
      const updated = await policyService.reextractDraft(targetId);
      populateEditorFromVersion(updated);
      toast.success('Images re-extracted cleanly via Gemini.');
      await fetchSettings();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to re-extract document images.'));
    } finally {
      setReextracting(false);
    }
  };

  // --- Legacy PDF Upload Handler ---
  const openPdfUploadModal = (category: string) => {
    const catInfo = data?.categories?.[category];
    setPdfCategory(category);
    setPdfTitle(catInfo?.defaultTitle || 'Hostel Document');
    setPdfVersionLabel(getNextVersionLabel(category));
    setPdfEffectiveDate(new Date().toISOString().split('T')[0]);
    setPdfScope(catInfo?.isBranchOverride ? 'BRANCH' : 'ORG');
    setSelectedPdf(null);
    setPdfModalOpen(true);
  };

  const handlePdfUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPdf) {
      toast.error('Please select a PDF file.');
      return;
    }
    try {
      setUploadingPdf(true);
      const formData = new FormData();
      formData.append('file', selectedPdf);
      formData.append('category', pdfCategory);
      formData.append('title', pdfTitle.trim());
      formData.append('versionLabel', pdfVersionLabel.trim());
      formData.append('effectiveDate', pdfEffectiveDate);
      formData.append('scope', pdfScope);
      if (pdfScope === 'BRANCH' && targetHostelParam) {
        formData.append('hostelId', targetHostelParam);
      }

      const res = await policyService.uploadDraft(formData);
      toast.success('PDF uploaded and structured for review.');
      setPdfModalOpen(false);
      setSelectedPdf(null);
      await fetchSettings();
      if (res?.version) {
        openReviewEditorModal(res.version);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to parse PDF document.'));
    } finally {
      setUploadingPdf(false);
    }
  };

  const openHistoryModal = async (documentId: string, title: string) => {
    try {
      setHistoryDocTitle(title);
      setLoadingHistory(true);
      setHistoryModalOpen(true);
      const versions = await policyService.getDocumentHistory(documentId);
      setHistoryVersions(versions);
    } catch {
      toast.error('Failed to load version history');
    } finally {
      setLoadingHistory(false);
    }
  };

  // Helper to update section item fields
  const updateSectionField = (idx: number, patch: Partial<PolicyStructuredSection>) => {
    setEditorSections((prev) => prev.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)));
  };

  if (loading) {
    return (
      <Card className="border-white/[0.08]">
        <CardContent className="p-8 flex items-center justify-center gap-3 text-xs text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
          Loading Documents &amp; Student Policies...
        </CardContent>
      </Card>
    );
  }

  const readiness = data?.readiness;

  return (
    <div className="space-y-6">
      {/* Header & Overall Readiness Banner */}
      <Card className="border border-white/[0.08] bg-card/60">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                Documents &amp; Student Policies
              </CardTitle>
              <CardDescription className="text-xs">
                Independently upload images (extracted via Gemini AI) or author structured text for Terms &amp; Conditions, Policies, and Rules &amp; Regulations.
                Branch context: <strong className="text-foreground">{branchName || selectedHostel || 'Organization Default'}</strong>
              </CardDescription>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {readiness?.isReady ? (
                <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 gap-1.5 py-1 px-3">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  3/3 Mandatory Published
                </Badge>
              ) : (
                <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/40 gap-1.5 py-1 px-3">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {readiness?.publishedCount || 0}/3 Configured
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Three Independent Document Category Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid grid-cols-1 sm:grid-cols-3 h-auto gap-1.5 bg-white/[0.03] border border-white/[0.08] p-1.5 rounded-xl">
          {ORDERED_CATEGORIES.map((catDef) => {
            const catData = data?.categories?.[catDef.key];
            const published = catData?.document?.currentPublishedVersionId;
            const draft = catData?.document?.draftVersionId;
            return (
              <TabsTrigger
                key={catDef.key}
                value={catDef.key}
                className="flex items-center justify-between gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg data-[state=active]:bg-amber-500 data-[state=active]:text-black"
              >
                <span className="truncate">{catDef.label}</span>
                {published ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 opacity-85" />
                ) : draft ? (
                  <Clock className="w-3.5 h-3.5 shrink-0 opacity-85" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 opacity-60" />
                )}
              </TabsTrigger>
            );
          })}
        </TabsList>

        {ORDERED_CATEGORIES.map((catDef) => {
          const catData = data?.categories?.[catDef.key];
          const doc = catData?.document;
          const published = doc?.currentPublishedVersionId;
          const draft = doc?.draftVersionId;
          const progress = catData?.acceptanceProgress || { acceptedCount: 0, totalStudents: 0, percentage: 0 };

          return (
            <TabsContent key={catDef.key} value={catDef.key} className="mt-4">
              <Card className="border border-white/[0.08]">
                <CardHeader className="border-b border-white/[0.06] pb-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base sm:text-lg font-bold">{catDef.label}</CardTitle>
                        {published && (
                          <Badge variant="outline" className="font-mono text-[11px] border-emerald-500/40 text-emerald-300 bg-emerald-500/10">
                            Published {published.versionLabel}
                          </Badge>
                        )}
                        {catData?.isBranchOverride ? (
                          <Badge variant="outline" className="text-[11px] border-sky-500/40 text-sky-300 bg-sky-500/10 gap-1">
                            <Building2 className="w-3 h-3" />
                            Branch Override
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] border-white/15 text-muted-foreground">
                            Organization Default
                          </Badge>
                        )}
                        {published?.sourceType && (
                          <Badge variant="outline" className="text-[10px] border-white/15 text-muted-foreground">
                            Source: {published.sourceType.replace('_', ' ')}
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="text-xs">{catData?.description}</CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {published && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setViewingDoc(published)}
                          className="text-xs h-8 gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview Current
                        </Button>
                      )}
                      {doc?._id && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openHistoryModal(doc._id, catDef.label)}
                          className="text-xs h-8 gap-1.5"
                        >
                          <History className="w-3.5 h-3.5" />
                          Previous Versions
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-5 sm:p-6 space-y-5">
                  {/* Pending Draft Callout */}
                  {draft && (
                    <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                          <Edit3 className="w-4 h-4" />
                          Draft Ready for Owner Review ({draft.versionLabel})
                          {draft.sourceType === 'IMAGE' && (
                            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-200">
                              Gemini Extracted
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Students cannot see or accept this version until you review and publish it.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openReviewEditorModal(draft)}
                          className="bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs h-8 gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Review, Edit &amp; Publish
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Student Acceptance Progress */}
                  {published && (
                    <div className="p-4 rounded-xl border border-white/[0.07] bg-white/[0.02] space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-primary" />
                          Student Acceptance Progress ({published.versionLabel})
                        </span>
                        <span className="font-mono text-muted-foreground">
                          {progress.acceptedCount} / {progress.totalStudents} students ({progress.percentage}%)
                        </span>
                      </div>
                      <Progress value={progress.percentage} className="h-2" />
                    </div>
                  )}

                  {/* Two Primary Authoring Methods */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-white/[0.02] flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                          Method 1: Upload Images (AI Extraction)
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Upload photos or scans (JPEG, PNG, WebP) of multi-page hostel rules. Gemini extracts the exact wording into editable sections for your approval.
                        </p>
                      </div>
                      <Button
                        type="button"
                        onClick={() => openImageUploadModal(catDef.key)}
                        className="w-full text-xs h-9 gap-2"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Document Images
                      </Button>
                    </div>

                    <div className="p-4 rounded-xl border border-white/[0.08] bg-white/[0.02] flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                            <PenTool className="w-4 h-4" />
                          </div>
                          Method 2: Manual Structured Entry
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Enter headings, subheadings, numbered clauses, bullet lists, paragraphs, and notices directly without calling Gemini AI.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openManualCreateModal(catDef.key)}
                        className="w-full text-xs h-9 gap-2"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        Create Manually
                      </Button>
                    </div>
                  </div>

                  {/* Secondary Optional PDF Upload */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs text-muted-foreground">
                    <span>Already have a digital text-based PDF? You can also import it directly.</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => openPdfUploadModal(catDef.key)}
                      className="text-xs h-7 gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      Upload Digital PDF
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          );
        })}
      </Tabs>

      {/* MODAL 1: Multi-Page Image Upload + Gemini Extraction */}
      <Dialog
        open={imageModalOpen}
        onOpenChange={(open) => {
          if (!uploadingImages) {
            if (!open) clearQueuedImages();
            setImageModalOpen(open);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              Upload Document Images for Extraction
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add ordered page photos (JPEG, PNG, or WebP, max 5MB/image, up to 10 pages). Gemini extracts text faithfully into a draft for your review.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleImageExtractionSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Document Title</Label>
                <Input value={imgTitle} onChange={(e) => setImgTitle(e.target.value)} required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Version</Label>
                  <Input value={imgVersionLabel} onChange={(e) => setImgVersionLabel(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Effective Date</Label>
                  <Input type="date" value={imgEffectiveDate} onChange={(e) => setImgEffectiveDate(e.target.value)} required />
                </div>
              </div>
            </div>

            {targetHostelParam && (
              <div className="space-y-1.5">
                <Label className="text-xs">Applicability Scope</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={imgScope === 'ORG' ? 'default' : 'outline'}
                    onClick={() => setImgScope('ORG')}
                    className="text-xs h-8"
                  >
                    Organization Default (All Branches)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={imgScope === 'BRANCH' ? 'default' : 'outline'}
                    onClick={() => setImgScope('BRANCH')}
                    className="text-xs h-8"
                  >
                    Branch Override ({branchName || selectedHostel})
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Page Images ({queuedImages.length}/10)</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => imgInputRef.current?.click()}
                  disabled={uploadingImages || queuedImages.length >= 10}
                  className="text-xs h-7 gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Page Image(s)
                </Button>
                <input
                  ref={imgInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleAddImageFiles}
                  className="hidden"
                />
              </div>

              {queuedImages.length === 0 ? (
                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-border/70 rounded-xl p-8 text-center hover:border-primary/50 transition-colors space-y-1.5"
                >
                  <ImageIcon className="w-8 h-8 mx-auto text-muted-foreground" />
                  <p className="text-xs font-medium text-foreground">Click to select document photos or scans</p>
                  <p className="text-[11px] text-muted-foreground">JPEG, PNG, or WebP • Order pages top-to-bottom before extracting</p>
                </button>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {queuedImages.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-2 rounded-lg border border-border/60 bg-secondary/20"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                          P{idx + 1}
                        </Badge>
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-12 h-12 object-cover rounded border border-border/40 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{item.file.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {(item.file.size / 1024).toFixed(0)} KB
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={idx === 0 || uploadingImages}
                          onClick={() => moveImagePage(idx, -1)}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={idx === queuedImages.length - 1 || uploadingImages}
                          onClick={() => moveImagePage(idx, 1)}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive"
                          disabled={uploadingImages}
                          onClick={() => removeImagePage(item.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {uploadingImages && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Uploading private assets &amp; extracting text via Gemini...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="h-2" />
              </div>
            )}

            {imageUploadError && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-xs text-destructive flex items-center justify-between gap-2">
                <span>{imageUploadError}</span>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setImageModalOpen(false)} disabled={uploadingImages}>
                Cancel
              </Button>
              <Button type="submit" disabled={uploadingImages || queuedImages.length === 0} className="gap-1.5">
                {uploadingImages ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {uploadingImages ? 'Extracting...' : 'Extract & Review Draft'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Structured Manual Entry / Draft Review & Publishing Modal */}
      <Dialog open={editorModalOpen} onOpenChange={(open) => !savingDraft && !publishing && setEditorModalOpen(open)}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="text-lg font-bold">
                  {editorMode === 'CREATE_MANUAL'
                    ? 'Manual Structured Document Entry'
                    : `Review & Approve Draft (${editorVersionLabel})`}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {editorMode === 'CREATE_MANUAL'
                    ? 'Author clean sections, numbered clauses, bullet points, paragraphs, and notices directly.'
                    : 'Verify every extracted heading, amount, rule, and date carefully before publishing to students.'}
                </DialogDescription>
              </div>
              {editorVersion?.originalAssetReferences && editorVersion.originalAssetReferences.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowOriginalAssets((v) => !v)}
                    className="text-xs h-7 gap-1"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    {showOriginalAssets ? 'Hide Images' : `Show Images (${editorVersion.originalAssetReferences.length})`}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={reextracting}
                    onClick={handleReextract}
                    className="text-xs h-7 gap-1"
                  >
                    {reextracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Re-extract
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          <div className="space-y-4">
            {/* Gemini Warnings & Unclear Passages */}
            {((editorVersion?.extractionMetadata?.warnings?.length || 0) > 0 ||
              (editorVersion?.extractionMetadata?.uncertainPassages?.length || 0) > 0) && (
              <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  Extraction Warnings — Manual Verification Required
                </p>
                {(editorVersion?.extractionMetadata?.warnings || []).map((w, i) => (
                  <p key={i} className="text-foreground/90">• {w}</p>
                ))}
                {(editorVersion?.extractionMetadata?.uncertainPassages || []).map((u, i) => (
                  <p key={i} className="text-amber-200 font-mono text-[11px]">
                    Page {u.pageNumber}: "{u.excerpt}" — {u.reason}
                  </p>
                ))}
              </div>
            )}

            {/* Original Uploaded Images Comparison */}
            {showOriginalAssets && editorVersion?.originalAssetReferences && editorVersion.originalAssetReferences.length > 0 && (
              <div className="p-3 rounded-xl border border-border/70 bg-secondary/20 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto">
                {editorVersion.originalAssetReferences.map((asset, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="text-[11px] text-muted-foreground">Page {asset.pageNumber || idx + 1}</div>
                    {signedSourceUrls[idx] ? (
                      <img
                        src={signedSourceUrls[idx]}
                        alt={`Page ${idx + 1}`}
                        className="w-full max-h-48 object-contain rounded border border-border/50 bg-black/20"
                      />
                    ) : (
                      <div className="h-28 flex items-center justify-center text-xs text-muted-foreground">
                        Loading preview...
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Metadata Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Document Title</Label>
                <Input value={editorTitle} onChange={(e) => setEditorTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Version Label</Label>
                <Input value={editorVersionLabel} onChange={(e) => setEditorVersionLabel(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Effective Date</Label>
                <Input type="date" value={editorEffectiveDate} onChange={(e) => setEditorEffectiveDate(e.target.value)} />
              </div>
            </div>

            {editorMode === 'CREATE_MANUAL' && targetHostelParam && (
              <div className="flex flex-wrap items-center gap-2">
                <Label className="text-xs mr-2">Scope:</Label>
                <Button
                  type="button"
                  size="sm"
                  variant={editorScope === 'ORG' ? 'default' : 'outline'}
                  onClick={() => setEditorScope('ORG')}
                  className="text-xs h-7"
                >
                  Organization Default
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={editorScope === 'BRANCH' ? 'default' : 'outline'}
                  onClick={() => setEditorScope('BRANCH')}
                  className="text-xs h-7"
                >
                  Branch Override ({branchName || selectedHostel})
                </Button>
              </div>
            )}

            {/* Structured vs Raw Mode Switch */}
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-xs font-medium text-muted-foreground">Editor Format</span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={editorInputStyle === 'STRUCTURED' ? 'default' : 'outline'}
                  onClick={() => setEditorInputStyle('STRUCTURED')}
                  className="text-xs h-7"
                >
                  Structured Sections
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={editorInputStyle === 'RAW' ? 'default' : 'outline'}
                  onClick={() => setEditorInputStyle('RAW')}
                  className="text-xs h-7"
                >
                  Plain Text
                </Button>
              </div>
            </div>

            {editorInputStyle === 'STRUCTURED' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Introduction / Preamble</Label>
                    <Textarea
                      rows={2}
                      value={editorIntro}
                      onChange={(e) => setEditorIntro(e.target.value)}
                      placeholder="Opening introduction paragraph..."
                      className="text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Important Notices (one per line)</Label>
                    <Textarea
                      rows={2}
                      value={editorNoticesText}
                      onChange={(e) => setEditorNoticesText(e.target.value)}
                      placeholder="e.g., Strict curfew after 10:00 PM."
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold">Document Sections ({editorSections.length})</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditorSections((prev) => [...prev, createEmptySection(prev.length + 1)])}
                      className="text-xs h-7 gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Section
                    </Button>
                  </div>

                  {editorSections.map((sec, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl border border-border/70 bg-secondary/15 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-primary">Section {idx + 1}</span>
                        {editorSections.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-destructive"
                            onClick={() => setEditorSections((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={sec.heading}
                          onChange={(e) => updateSectionField(idx, { heading: e.target.value })}
                          placeholder="Section Heading"
                          className="text-xs h-8"
                        />
                        <Input
                          value={sec.subheading || ''}
                          onChange={(e) => updateSectionField(idx, { subheading: e.target.value })}
                          placeholder="Optional Subheading"
                          className="text-xs h-8"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Paragraphs (one per line)</Label>
                          <Textarea
                            rows={3}
                            value={(sec.paragraphs || []).join('\n')}
                            onChange={(e) =>
                              updateSectionField(idx, { paragraphs: e.target.value.split('\n') })
                            }
                            className="text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Numbered Points (one per line)</Label>
                          <Textarea
                            rows={3}
                            value={(sec.numberedPoints || []).join('\n')}
                            onChange={(e) =>
                              updateSectionField(idx, { numberedPoints: e.target.value.split('\n') })
                            }
                            className="text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Bullet Points (one per line)</Label>
                          <Textarea
                            rows={3}
                            value={(sec.bulletPoints || []).join('\n')}
                            onChange={(e) =>
                              updateSectionField(idx, { bulletPoints: e.target.value.split('\n') })
                            }
                            className="text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs">Full Document Text (automatically formatted into sections on save)</Label>
                <Textarea
                  rows={14}
                  value={editorRawText}
                  onChange={(e) => setEditorRawText(e.target.value)}
                  className="font-mono text-xs leading-relaxed"
                />
              </div>
            )}
          </div>

          <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t border-border/50">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setViewingDoc({
                  id: editorVersion?.id || 'preview',
                  documentId: editorVersion?.documentId || '',
                  category: editorCategory as PolicyVersionItem['category'],
                  title: editorTitle,
                  versionNumber: editorVersion?.versionNumber || 1,
                  versionLabel: editorVersionLabel,
                  effectiveDate: editorEffectiveDate,
                  status: 'DRAFT',
                  contentHash: editorVersion?.contentHash || '',
                  structuredContent: buildStructuredPayload(),
                  rawText: editorRawText,
                })
              }
              className="text-xs gap-1.5 mr-auto"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview Layout
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={savingDraft || publishing}
              onClick={handleSaveEditorDraft}
              className="text-xs gap-1.5"
            >
              {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Save Draft
            </Button>

            <Button
              type="button"
              disabled={savingDraft || publishing}
              onClick={handlePublishFromEditor}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5"
            >
              {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {publishing ? 'Publishing...' : 'Approve & Publish Version'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Optional Digital PDF Upload */}
      <Dialog open={pdfModalOpen} onOpenChange={(open) => !uploadingPdf && setPdfModalOpen(open)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Digital PDF Draft</DialogTitle>
            <DialogDescription className="text-xs">
              Import an existing text-based PDF (max 10 MB) for review and publishing.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePdfUploadSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Document Title</Label>
              <Input value={pdfTitle} onChange={(e) => setPdfTitle(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Version Label</Label>
                <Input value={pdfVersionLabel} onChange={(e) => setPdfVersionLabel(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Effective Date</Label>
                <Input type="date" value={pdfEffectiveDate} onChange={(e) => setPdfEffectiveDate(e.target.value)} required />
              </div>
            </div>
            {targetHostelParam && (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant={pdfScope === 'ORG' ? 'default' : 'outline'} onClick={() => setPdfScope('ORG')} className="text-xs h-8">
                  Org Default
                </Button>
                <Button type="button" size="sm" variant={pdfScope === 'BRANCH' ? 'default' : 'outline'} onClick={() => setPdfScope('BRANCH')} className="text-xs h-8">
                  Branch Override
                </Button>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs">PDF File</Label>
              <Input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setSelectedPdf(e.target.files?.[0] || null)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPdfModalOpen(false)} disabled={uploadingPdf}>
                Cancel
              </Button>
              <Button type="submit" disabled={uploadingPdf || !selectedPdf}>
                {uploadingPdf ? 'Parsing PDF...' : 'Upload & Review'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Document Version History */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              Version History — {historyDocTitle}
            </DialogTitle>
          </DialogHeader>
          {loadingHistory ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
              Loading version history...
            </div>
          ) : historyVersions.length === 0 ? (
            <p className="text-xs text-muted-foreground p-4">No versions recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {historyVersions.map((ver) => (
                <div
                  key={ver._id || ver.id}
                  className="p-3.5 rounded-xl border border-border/60 bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{ver.title}</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {ver.versionLabel || `v${ver.versionNumber}`}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          ver.status === 'PUBLISHED'
                            ? 'border-emerald-500/40 text-emerald-300'
                            : 'border-white/20 text-muted-foreground'
                        }`}
                      >
                        {ver.status}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Effective {new Date(ver.effectiveDate).toLocaleDateString('en-IN')}
                      </span>
                      {ver.sourceType && <span>Source: {ver.sourceType}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ver.status !== 'PUBLISHED' && ver.status !== 'SUPERSEDED' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setHistoryModalOpen(false);
                          openReviewEditorModal(ver);
                        }}
                        className="text-xs h-7"
                      >
                        Edit Draft
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setViewingDoc(ver)}
                      className="text-xs h-7 gap-1"
                    >
                      <FileText className="w-3 h-3" />
                      View
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Document Viewer Modal */}
      <PolicyDocumentViewer
        isOpen={Boolean(viewingDoc)}
        onClose={() => setViewingDoc(null)}
        document={viewingDoc}
        hostelName={branchName || selectedHostel}
      />
    </div>
  );
}
