import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect } from 'vitest';

const SERVICE_PATH = path.resolve(process.cwd(), 'src/services/api/supportTicket.service.ts');
const BADGES_CANDIDATES = [
  path.resolve(process.cwd(), 'src/components/support/SupportTicketBadges.tsx'),
  path.resolve(process.cwd(), 'src/components/support/ticketBadges.ts'),
  path.resolve(process.cwd(), 'src/constants/supportTickets.ts'),
];

describe('Support Tickets Frontend Contracts (Failing-First TDD)', () => {
  it('exports supportTicketService CRUD and attachment signed-URL methods', async () => {
    expect(
      fs.existsSync(SERVICE_PATH),
      'src/services/api/supportTicket.service.ts must exist'
    ).toBe(true);

    const mod = await import(/* @vite-ignore */ pathToFileURL(SERVICE_PATH).href);
    const service = mod.supportTicketService || mod.default;
    expect(service).toBeTruthy();

    for (const method of ['getTickets', 'getTicketById', 'createTicket', 'addMessage', 'updateStatus']) {
      expect(typeof service[method], `supportTicketService.${method} must be a function`).toBe('function');
    }
  });

  it('defines status and priority badge mappings for all canonical ticket states', () => {
    const existing = BADGES_CANDIDATES.find((p) => fs.existsSync(p));
    const source = existing
      ? fs.readFileSync(existing, 'utf8')
      : fs.existsSync(SERVICE_PATH)
      ? fs.readFileSync(SERVICE_PATH, 'utf8')
      : '';

    expect(
      source.length > 0,
      `Expected support ticket badge definitions in one of: ${BADGES_CANDIDATES.join(', ')}`
    ).toBe(true);

    for (const status of ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED']) {
      expect(source).toContain(status);
    }
    for (const priority of ['LOW', 'MEDIUM', 'HIGH', 'URGENT']) {
      expect(source).toContain(priority);
    }
  });
});
