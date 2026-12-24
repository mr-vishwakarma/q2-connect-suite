import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '@/lib/api';

const TRACKER_PATH = path.resolve(process.cwd(), 'src/lib/featureUsageTracker.ts');

describe('featureUsageTracker Contracts (Failing-First TDD)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('deduplicates feature_open per route visit and fails silently on network error', async () => {
    expect(
      fs.existsSync(TRACKER_PATH),
      'src/lib/featureUsageTracker.ts must exist'
    ).toBe(true);

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } } as never);
    const mod = await import(/* @vite-ignore */ pathToFileURL(TRACKER_PATH).href);
    const trackFeatureOpen = mod.trackFeatureOpen || mod.featureUsageTracker?.trackFeatureOpen;
    expect(typeof trackFeatureOpen).toBe('function');

    await trackFeatureOpen('student_management', '/admin/students');
    await trackFeatureOpen('student_management', '/admin/students');
    expect(postSpy).toHaveBeenCalledTimes(1);

    // Fails silently on network error without throwing
    postSpy.mockRejectedValueOnce(new Error('Network down'));
    await expect(
      Promise.resolve(trackFeatureOpen('fee_management', '/admin/fees'))
    ).resolves.not.toThrow();
  });
});
