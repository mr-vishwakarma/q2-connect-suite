import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StudentCustomResponsesViewer } from '@/components/registration/DynamicRegistrationRenderer';

const APP_PATH = path.resolve(process.cwd(), 'src/App.tsx');
const ALL_STUDENTS_PATH = path.resolve(process.cwd(), 'src/pages/admin/AllStudents.tsx');
const RENDERER_PATH = path.resolve(
  process.cwd(),
  'src/components/registration/DynamicRegistrationRenderer.tsx'
);

describe('Student Detail & AllStudents Contracts (Failing-First TDD)', () => {
  it('App.tsx registers /admin/students/:id detail route', () => {
    const appSrc = fs.readFileSync(APP_PATH, 'utf8');
    expect(appSrc).toMatch(/path=["']students\/:id["']|path=["']\/admin\/students\/:id["']/);
  });

  it('AllStudents.tsx hides adminOnly actions from warden, renders server total, and has zero Q2 literals', () => {
    const src = fs.readFileSync(ALL_STUDENTS_PATH, 'utf8');

    // Zero hardcoded Q2 literals
    expect(src).not.toMatch(/['"]Q2(?:\.0|\.1)?['"]/);

    // Displays authoritative total instead of filteredStudents.length
    expect(src).not.toContain('{filteredStudents.length} students');
    expect(src).toMatch(/\{total\}\s+students/);

    // Gates adminOnly actions (Invite / Edit / Delete) behind isAdmin
    expect(src).toMatch(/isAdmin\s*&&[\s\S]{0,600}(?:handleResendInvite|openEditDialog|deleteStudent)/);
  });

  it('StudentCustomResponsesViewer reads customFields/profileCustomFields values and fileName', () => {
    const src = fs.readFileSync(RENDERER_PATH, 'utf8');
    expect(src).toContain('customFields');
    expect(src).toContain('profileCustomFields');
    expect(src).toContain('fileName');

    const Viewer = StudentCustomResponsesViewer as unknown as React.ComponentType<Record<string, unknown>>;
    vi.restoreAllMocks();
    render(
      <Viewer
        studentId="stu-1"
        customFields={{ blood_group: 'O+' }}
        profileCustomFields={{ shirt_size: 'L' }}
        snapshots={[]}
        files={[{ fieldId: 'id_proof', fileId: 'f-1', url: 'https://example.com/id.pdf', fileName: 'aadhaar_copy.pdf' }]}
      />
    );

    expect(screen.getByText('aadhaar_copy.pdf')).toBeInTheDocument();
    expect(screen.getByText('O+')).toBeInTheDocument();
    expect(screen.getByText('L')).toBeInTheDocument();
  });
});
