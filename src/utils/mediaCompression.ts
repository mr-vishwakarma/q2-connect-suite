export interface CompressedMediaResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  fileType: 'image' | 'video';
}

export const COMPLAINT_MEDIA_LIMITS = {
  maxFiles: 4,
  maxVideos: 1,
  maxImageBytes: 3 * 1024 * 1024,
  maxVideoBytes: 15 * 1024 * 1024,
  maxVideoDurationSec: 30,
  maxImageDimPx: 1280,
  imageQuality: 0.72,
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'] as const,
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function loadVideoDurationSeconds(file: File): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (val: number | null) => {
      clearTimeout(timeout);
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(url);
      resolve(val);
    };
    const timeout = setTimeout(() => done(null), 4000);
    video.onloadedmetadata = () => {
      done(Number.isFinite(video.duration) ? video.duration : null);
    };
    video.onerror = () => done(null);
    video.src = url;
  });
}

/**
 * Resizes and compresses an image client-side using HTML5 Canvas.
 * Falls back cleanly to the original file if canvas encoding is unavailable
 * or does not reduce file size.
 */
export async function compressComplaintImage(file: File): Promise<CompressedMediaResult> {
  const originalSize = file.size;
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return { file, originalSize, compressedSize: originalSize, fileType: 'image' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });

    const maxDim = COMPLAINT_MEDIA_LIMITS.maxImageDimPx;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalSize, compressedSize: originalSize, fileType: 'image' };
    }
    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, COMPLAINT_MEDIA_LIMITS.imageQuality)
    );

    if (!blob || blob.size >= originalSize) {
      return { file, originalSize, compressedSize: originalSize, fileType: 'image' };
    }

    const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'complaint_image';
    const compressedFile = new File([blob], `${baseName}${ext}`, {
      type: targetMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalSize,
      compressedSize: compressedFile.size,
      fileType: 'image',
    };
  } catch {
    return { file, originalSize, compressedSize: originalSize, fileType: 'image' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Validates and compresses a selected complaint media file (image or short video).
 */
export async function prepareComplaintMediaFile(file: File): Promise<CompressedMediaResult> {
  const mime = file.type.toLowerCase();
  const isImage = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
  const isVideo = mime === 'video/mp4' || mime === 'video/webm';

  if (!isImage && !isVideo) {
    throw new Error(`Unsupported file "${file.name}". Use JPEG, PNG, WebP images or MP4/WebM videos.`);
  }

  if (isImage) {
    const result = await compressComplaintImage(file);
    if (result.compressedSize > COMPLAINT_MEDIA_LIMITS.maxImageBytes) {
      throw new Error(`Image "${file.name}" is still larger than 3 MB after compression.`);
    }
    return result;
  }

  if (file.size > COMPLAINT_MEDIA_LIMITS.maxVideoBytes) {
    throw new Error(`Video "${file.name}" exceeds the 15 MB limit. Please trim or compress it.`);
  }

  const duration = await loadVideoDurationSeconds(file);
  if (duration !== null && duration > COMPLAINT_MEDIA_LIMITS.maxVideoDurationSec + 0.5) {
    throw new Error(`Video "${file.name}" is ${Math.round(duration)}s long. Max allowed length is 30 seconds.`);
  }

  return {
    file,
    originalSize: file.size,
    compressedSize: file.size,
    fileType: 'video',
  };
}
