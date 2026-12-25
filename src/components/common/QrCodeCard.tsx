import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Share2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';

export interface QrCodeCardProps {
  url: string;
  hostelName: string;
  slug: string;
  size?: number;
}

export function QrCodeCard({ url, hostelName, slug, size = 200 }: QrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Public hostel URL copied!');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy link. Please copy it manually.');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${slug || 'hostel'}-hosteliq-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: hostelName,
          text: `View ${hostelName} on Hosteliq`,
          url,
        });
        return;
      } catch {
        // User cancelled or share unavailable; fall back to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="rounded-2xl bg-white p-3.5 border border-slate-200 shadow-sm">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR code for ${hostelName} (${url})`}
            width={size}
            height={size}
            className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
          />
        ) : (
          <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-lg bg-slate-100 animate-pulse" />
        )}
      </div>

      <div className="space-y-1 max-w-full">
        <p className="text-sm font-semibold text-foreground">{hostelName}</p>
        <p className="text-xs font-mono text-purple-300 break-all">{url}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 w-full">
        <Button type="button" variant="outline" onClick={handleCopy} className="min-h-[40px] gap-1.5 text-xs">
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy Link'}</span>
        </Button>
        <Button type="button" variant="outline" onClick={handleDownloadQr} disabled={!qrDataUrl} className="min-h-[40px] gap-1.5 text-xs">
          <Download className="w-3.5 h-3.5" />
          <span>Save QR</span>
        </Button>
        <Button type="button" variant="outline" onClick={handleShare} className="min-h-[40px] gap-1.5 text-xs">
          <Share2 className="w-3.5 h-3.5" />
          <span>Share</span>
        </Button>
        <Button asChild type="button" className="min-h-[40px] gap-1.5 text-xs bg-primary hover:bg-primary/90">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Page</span>
          </a>
        </Button>
      </div>
    </div>
  );
}
