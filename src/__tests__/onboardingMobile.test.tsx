import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { OnboardTenantModal } from '@/components/super-admin/OnboardTenantModal';
import { billingService } from '@/services/api/billing.service';

const MODAL_PATH = path.resolve(
  process.cwd(),
  'src/components/super-admin/OnboardTenantModal.tsx'
);

describe('OnboardTenantModal Mobile & KYC Persistence Contracts (Failing-First TDD)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(billingService, 'getPlans').mockResolvedValue([]);
  });

  it('has zero "hidden sm:inline" hiding step labels and displays "Step ${currentStep} of 6"', () => {
    const src = fs.readFileSync(MODAL_PATH, 'utf8');
    expect(src).not.toContain('hidden sm:inline');
    expect(src).toContain('Step ${currentStep} of 6');
    expect(src).not.toContain('Step ${currentStep} of 5');
  });

  it('uses shrink-0, min-h-0, overscroll-contain, and gap-0 for mobile dialog scroll layout', () => {
    const src = fs.readFileSync(MODAL_PATH, 'utf8');
    expect(src).toContain('shrink-0');
    expect(src).toContain('min-h-0');
    expect(src).toContain('overscroll-contain');
    expect(src).toContain('gap-0');
  });

  it('passes ORGANIZATION_AADHAAR category on KYC document upload', () => {
    const src = fs.readFileSync(MODAL_PATH, 'utf8');
    expect(src).toMatch(/['"]ORGANIZATION_AADHAAR['"]/);
  });

  it('excludes aadhaarNumber and aadhaarDocument from sessionStorage draft persistence', () => {
    const src = fs.readFileSync(MODAL_PATH, 'utf8');
    expect(src).toContain('sessionStorage');
    const writesAadhaarDirectly = /sessionStorage\.setItem\([^)]*formData[^)]*\)/.test(src);
    expect(writesAadhaarDirectly).toBe(false);
    expect(src).toMatch(/aadhaarNumber\s*:\s*(?:undefined|['"]['"])|delete\s+\w+\.aadhaarNumber|aadhaarNumber\s*,\s*aadhaarDocument/);
  });

  it('resets formData state on Done & Close', () => {
    const src = fs.readFileSync(MODAL_PATH, 'utf8');
    const doneIdx = src.indexOf('Done &amp; Close');
    expect(doneIdx).toBeGreaterThan(-1);
    const handlerSlice = src.slice(Math.max(0, doneIdx - 600), doneIdx);
    expect(handlerSlice).toContain('setFormData(');
  });

  it('renders Step 1 of 6 badge and visible step label when opened', async () => {
    render(
      <MemoryRouter>
        <OnboardTenantModal isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Step 1 of 6/i)).toBeInTheDocument();
    const kycLabel = screen.getByText(/KYC & Entity/i);
    expect(kycLabel.className).not.toContain('hidden');
  });
});
