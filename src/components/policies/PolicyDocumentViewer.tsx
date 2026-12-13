import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  FileText,
  Calendar,
  ShieldCheck,
  Hash,
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { policyService, PolicyVersionItem } from '@/services/api/policy.service';
import { DocumentBlocksRenderer } from '@/components/policies/DocumentBlocksRenderer';
import { buildFormattedDownloadLines } from '@/utils/documentBlocks';

interface PolicyDocumentViewerProps {
  isOpen: boolean;
  onClose: () => void;
  document: PolicyVersionItem | null;
  hostelName?: string;
}

export function PolicyDocumentViewer({
  isOpen,
  onClose,
  document: policyDoc,
  hostelName,
}: PolicyDocumentViewerProps) {
  const [copiedHash, setCopiedHash] = useState(false);
  const [showImages, setShowImages] = useState(false);
  const [loadingImages, setLoadingImages] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<number, string>>({});

  if (!policyDoc) return null;

  const handleCopyHash = () => {
    if (policyDoc.contentHash) {
      navigator.clipboard.writeText(policyDoc.contentHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    }
  };

  const assets = policyDoc.originalAssetReferences || [];
  const effectiveDateStr = policyDoc.effectiveDate
    ? new Date(policyDoc.effectiveDate).toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
    : 'Immediate';

  const handleToggleImages = async () => {
    const next = !showImages;
    setShowImages(next);
    if (next && assets.length > 0 && Object.keys(signedUrls).length === 0) {
      try {
        setLoadingImages(true);
        const resolved: Record<number, string> = {};
        await Promise.all(
          assets.map(async (asset, idx) => {
            try {
              const url = await policyService.getSignedAssetUrl(asset.endpointUrl);
              if (url) resolved[idx] = url;
            } catch {
              // ignore single image failure
            }
          })
        );
        setSignedUrls(resolved);
      } finally {
        setLoadingImages(false);
      }
    }
  };

  const handleDownloadFormatted = () => {
    const lines = [
      policyDoc.title || 'Hostel Document',
      `Hostel / Branch: ${hostelName || 'Assigned Branch'}`,
      `Version: ${policyDoc.versionLabel || `v${policyDoc.versionNumber}`}`,
      `Effective Date: ${effectiveDateStr}`,
      policyDoc.contentHash ? `Verification SHA-256: ${policyDoc.contentHash}` : '',
      '------------------------------------------------------------',
      '',
      ...buildFormattedDownloadLines(policyDoc.structuredContent, policyDoc.rawText),
    ];

    const blob = new Blob([lines.filter((l) => l !== undefined).join('\n')], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${(policyDoc.title || 'hostel-document').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${policyDoc.versionLabel || 'v1'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] w-[calc(100vw-1rem)] sm:w-full flex flex-col p-0 overflow-hidden bg-background border-border text-foreground shadow-2xl">
        <DialogHeader className="p-4 sm:p-6 border-b border-border/80 bg-card/60 backdrop-blur shrink-0 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight text-foreground break-words">
                  {policyDoc.title || 'Hostel Policy Document'}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Official hostel publication for{' '}
                  <span className="font-semibold text-foreground">
                    {hostelName || 'your assigned hostel branch'}
                  </span>
                </DialogDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="border-primary/35 text-primary bg-primary/10 text-xs px-2.5 py-0.5">
                {policyDoc.versionLabel || `v${policyDoc.versionNumber}`}
              </Badge>
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-300 bg-emerald-500/10 text-xs px-2.5 py-0.5 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {policyDoc.status === 'PUBLISHED' ? 'Published' : policyDoc.status || 'Document'}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadFormatted}
                className="h-7 px-2.5 text-xs gap-1.5 border-border"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-y-2 gap-x-5 text-xs text-muted-foreground pt-1 border-t border-border/40">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>Effective: <strong>{effectiveDateStr}</strong></span>
            </div>

            {policyDoc.contentHash && (
              <div className="flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="font-mono text-[11px] truncate max-w-[180px]" title={policyDoc.contentHash}>
                  SHA: {policyDoc.contentHash.slice(0, 10)}...{policyDoc.contentHash.slice(-6)}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHash}
                  className="hover:text-foreground transition-colors p-0.5 rounded"
                  title="Copy cryptographic SHA-256 hash"
                >
                  {copiedHash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            )}

            {assets.length > 0 && (
              <button
                type="button"
                onClick={handleToggleImages}
                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                {showImages ? 'Hide' : 'View'} Source Page Images ({assets.length})
                {showImages ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 p-4 sm:p-6 overflow-y-auto bg-[#090B12]">
          <div className="max-w-3xl mx-auto space-y-5">
            {showImages && assets.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#111520] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-white">
                  <span>Original Uploaded Document Pages</span>
                  {loadingImages && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {assets.map((asset, idx) => (
                    <div key={idx} className="rounded-lg border border-white/10 bg-black/40 p-2 space-y-1.5">
                      <div className="text-[11px] text-zinc-400 flex justify-between">
                        <span>Page {asset.pageNumber || idx + 1}</span>
                        <span className="truncate max-w-[140px]">{asset.fileName}</span>
                      </div>
                      {signedUrls[idx] ? (
                        <img
                          src={signedUrls[idx]}
                          alt={`Document page ${asset.pageNumber || idx + 1}`}
                          className="w-full max-h-72 object-contain rounded border border-white/10 bg-white"
                          loading="lazy"
                        />
                      ) : (
                        <div className="h-36 flex items-center justify-center text-xs text-zinc-400">
                          {loadingImages ? 'Loading secure page image...' : 'Image preview unavailable'}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-[#FFFFFF] text-[#171717] p-6 sm:p-8 shadow-xl border border-zinc-200">
              <DocumentBlocksRenderer
                structuredContent={policyDoc.structuredContent}
                rawText={policyDoc.rawText}
                theme="paper"
              />
            </div>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
