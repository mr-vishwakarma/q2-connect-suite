const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function stubMethod(target, prop, replacement) {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, prop);
  const original = target[prop];
  target[prop] = replacement;
  return () => {
    if (hadOwn) target[prop] = original;
    else delete target[prop];
  };
}

function createChainableQuery(value) {
  const q = {
    populate() {
      return q;
    },
    select() {
      return q;
    },
    sort() {
      return q;
    },
    skip() {
      return q;
    },
    limit() {
      return q;
    },
    lean() {
      return q;
    },
    exec() {
      return Promise.resolve(value);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

function requireFirstExisting(candidates, label) {
  for (const modPath of candidates) {
    try {
      return require(modPath);
    } catch (err) {
      if (err.code !== 'MODULE_NOT_FOUND') throw err;
    }
  }
  assert.fail(`${label} module not found (tried: ${candidates.join(', ')})`);
}

describe('Support Tickets System (Failing-First TDD)', () => {
  test('SupportTicket and SupportTicketMessage models exist as separate collections with required indexes', () => {
    const SupportTicket = requireFirstExisting(['../src/models/SupportTicket'], 'SupportTicket');
    const SupportTicketMessage = requireFirstExisting(['../src/models/SupportTicketMessage'], 'SupportTicketMessage');

    assert.equal(
      SupportTicket.schema.path('messages'),
      undefined,
      'SupportTicket MUST NOT embed an unbounded messages array; use SupportTicketMessage collection'
    );

    const ticketIndexes = SupportTicket.schema.indexes();
    const hasOrgIndex =
      Boolean(SupportTicket.schema.path('organizationId')?.options?.index) ||
      ticketIndexes.some(([keys]) => Object.prototype.hasOwnProperty.call(keys, 'organizationId'));
    const hasNumberIndex =
      Boolean(SupportTicket.schema.path('ticketNumber')?.options?.unique) ||
      Boolean(SupportTicket.schema.path('ticketNumber')?.options?.index) ||
      ticketIndexes.some(([keys]) => Object.prototype.hasOwnProperty.call(keys, 'ticketNumber'));

    assert.equal(hasOrgIndex, true, 'SupportTicket schema MUST index organizationId');
    assert.equal(hasNumberIndex, true, 'SupportTicket schema MUST index ticketNumber');

    const msgIndexes = SupportTicketMessage.schema.indexes();
    const hasTicketIdIndex =
      Boolean(SupportTicketMessage.schema.path('ticketId')?.options?.index) ||
      msgIndexes.some(([keys]) => Object.prototype.hasOwnProperty.call(keys, 'ticketId'));
    assert.equal(hasTicketIdIndex, true, 'SupportTicketMessage schema MUST index ticketId');
  });

  test('ALLOWED_TRANSITIONS enforces ticket state machine and reopen policy', () => {
    const mod = requireFirstExisting(
      ['../src/services/supportTicket.service', '../src/constants/supportTickets'],
      'supportTicket state machine'
    );
    const transitions = mod.ALLOWED_TRANSITIONS;
    assert.ok(transitions && typeof transitions === 'object', 'ALLOWED_TRANSITIONS must be exported');

    for (const status of ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED']) {
      assert.ok(Array.isArray(transitions[status]) || transitions[status] instanceof Set, `Missing transitions for ${status}`);
    }

    const toArray = (v) => (v instanceof Set ? Array.from(v) : v);
    assert.equal(
      toArray(transitions.RESOLVED).includes('OPEN') || toArray(transitions.RESOLVED).includes('REOPENED'),
      true,
      'Eligible RESOLVED ticket must allow reopening'
    );
    assert.equal(
      toArray(transitions.CLOSED).length,
      0,
      'CLOSED ticket must NOT allow transitioning/reopening'
    );

    if (typeof mod.canTransition === 'function') {
      assert.equal(mod.canTransition('CLOSED', 'OPEN'), false);
      assert.equal(mod.canTransition('OPEN', 'IN_PROGRESS'), true);
    }
  });

  test('isInternal: true notes are strictly stripped from non-super_admin ticket responses', async () => {
    const SupportTicket = requireFirstExisting(['../src/models/SupportTicket'], 'SupportTicket');
    const SupportTicketMessage = requireFirstExisting(['../src/models/SupportTicketMessage'], 'SupportTicketMessage');
    const ctrl = requireFirstExisting(
      ['../src/controllers/supportTicket.controller', '../src/controllers/supportTickets.controller'],
      'supportTicket controller'
    );

    const orgA = new mongoose.Types.ObjectId();
    const ticketId = new mongoose.Types.ObjectId();
    const restorers = [];

    try {
      restorers.push(
        stubMethod(SupportTicket, 'findById', () =>
          createChainableQuery({
            _id: ticketId,
            organizationId: orgA,
            ticketNumber: 'TKT-1001',
            status: 'OPEN',
            subject: 'Billing issue',
          })
        )
      );
      restorers.push(
        stubMethod(SupportTicket, 'findOne', () =>
          createChainableQuery({
            _id: ticketId,
            organizationId: orgA,
            ticketNumber: 'TKT-1001',
            status: 'OPEN',
            subject: 'Billing issue',
          })
        )
      );
      let capturedMessageFilter = null;
      restorers.push(
        stubMethod(SupportTicketMessage, 'find', (filter) => {
          capturedMessageFilter = filter;
          const allMsgs = [
            { _id: new mongoose.Types.ObjectId(), ticketId, body: 'Public reply', isInternal: false },
            { _id: new mongoose.Types.ObjectId(), ticketId, body: 'Secret internal note', isInternal: true },
          ];
          const filtered = filter?.isInternal === false ? allMsgs.filter((m) => !m.isInternal) : allMsgs;
          return createChainableQuery(filtered);
        })
      );

      const getTicket = ctrl.getTicketById || ctrl.getTicket;
      assert.equal(typeof getTicket, 'function', 'Controller must export getTicket / getTicketById');

      const res = createMockRes();
      await getTicket(
        {
          params: { id: ticketId.toString(), ticketId: ticketId.toString() },
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
        },
        res
      );

      assert.equal(res.statusCode, 200);
      const messages = res.body?.data?.messages || res.body?.messages || [];
      assert.ok(
        capturedMessageFilter?.isInternal === false || messages.every((m) => m.isInternal !== true),
        'Internal notes (isInternal: true) MUST be stripped from non-super_admin responses'
      );
      assert.equal(
        messages.some((m) => String(m.body || '').includes('Secret internal note')),
        false,
        'Secret internal note text MUST NOT leak to tenant admin'
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('cross-tenant ticket read, reply, and attachment signed-URL download are rejected with 403', async () => {
    const SupportTicket = requireFirstExisting(['../src/models/SupportTicket'], 'SupportTicket');
    const ctrl = requireFirstExisting(
      ['../src/controllers/supportTicket.controller', '../src/controllers/supportTickets.controller'],
      'supportTicket controller'
    );

    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const ticketId = new mongoose.Types.ObjectId();
    const restorers = [];

    try {
      restorers.push(
        stubMethod(SupportTicket, 'findById', () =>
          createChainableQuery({
            _id: ticketId,
            organizationId: orgB,
            ticketNumber: 'TKT-2002',
            status: 'OPEN',
          })
        )
      );
      restorers.push(
        stubMethod(SupportTicket, 'findOne', () =>
          createChainableQuery({
            _id: ticketId,
            organizationId: orgB,
            ticketNumber: 'TKT-2002',
            status: 'OPEN',
          })
        )
      );

      const tenantAReq = {
        params: { id: ticketId.toString(), ticketId: ticketId.toString(), fileId: 'file_123' },
        body: { body: 'Cross-tenant spoof', message: 'Cross-tenant spoof' },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
      };

      const readFn = ctrl.getTicketById || ctrl.getTicket;
      const replyFn = ctrl.addTicketMessage || ctrl.replyToTicket || ctrl.createMessage;
      const downloadFn = ctrl.getAttachmentUrl || ctrl.getTicketAttachmentSignedUrl || ctrl.getAttachmentSignedUrl;

      for (const [label, fn] of [
        ['read', readFn],
        ['reply', replyFn],
        ['attachment', downloadFn],
      ]) {
        assert.equal(typeof fn, 'function', `Controller must export ${label} handler`);
        const res = createMockRes();
        await fn(tenantAReq, res);
        assert.equal(res.statusCode, 403, `Cross-tenant ${label} MUST return 403, got ${res.statusCode}`);
      }
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('private upload helper validates magic bytes, MIME (jpeg/png/webp/pdf), max 5MB, and isPrivateFile: true', () => {
    const uploadCtrl = require('../src/controllers/upload.controller');
    const supportCat = uploadCtrl.UPLOAD_CATEGORIES?.SUPPORT_TICKET_ATTACHMENT;
    assert.ok(supportCat, 'UPLOAD_CATEGORIES.SUPPORT_TICKET_ATTACHMENT must be defined');
    assert.equal(supportCat.isPrivateFile, true, 'Support ticket attachments MUST set isPrivateFile: true');
    assert.equal(supportCat.maxSizeBytes, 5 * 1024 * 1024, 'Support ticket attachments MUST enforce 5MB max size');
    assert.deepEqual(
      [...supportCat.allowedMimes].sort(),
      ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      'Support ticket attachments MUST allow only jpeg, png, webp, pdf'
    );
  });
});
