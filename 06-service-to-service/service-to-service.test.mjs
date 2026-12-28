import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { diffContracts } from './contract-diff.mjs';
import { createMiniShopCoordinator, createWalletAbcMock } from './fault-injection-mock.mjs';

function loadContract(filename) {
  const url = new URL(`./contracts/${filename}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

// ---------------------------------------------------------------------------
// Part A: OpenAPI 3.1 Contract Compatibility Tests (CT-01 .. CT-03)
// ---------------------------------------------------------------------------

test('CT-01: v1 -> v2-compatible passes with zero breaking changes and reports additive changes', () => {
  const v1 = loadContract('wallet-abc-openapi.v1.json');
  const v2Compatible = loadContract('wallet-abc-openapi.v2-compatible.json');

  const result = diffContracts(v1, v2Compatible);

  assert.equal(result.compatible, true);
  assert.deepEqual(result.breakingChanges, []);

  const additiveCodes = result.additiveChanges.map((item) => item.code);
  assert.ok(additiveCodes.includes('REQUEST_OPTIONAL_FIELD_ADDED'));
  assert.ok(additiveCodes.includes('RESPONSE_FIELD_ADDED'));
  assert.ok(additiveCodes.includes('ENDPOINT_ADDED'));

  const additivePaths = result.additiveChanges.map((item) => item.path);
  assert.ok(additivePaths.some((p) => p.endsWith('request.metadata')));
  assert.ok(additivePaths.some((p) => p.endsWith('response[201].riskScore')));
  assert.ok(additivePaths.includes('GET /payments/intents/{paymentId}'));
});

test('CT-02: v1 -> v2-breaking fails and catches all 4 exact breaking change codes', () => {
  const v1 = loadContract('wallet-abc-openapi.v1.json');
  const v2Breaking = loadContract('wallet-abc-openapi.v2-breaking.json');

  const result = diffContracts(v1, v2Breaking);

  assert.equal(result.compatible, false);
  const breakingCodes = new Set(result.breakingChanges.map((item) => item.code));

  assert.deepEqual(
    breakingCodes,
    new Set([
      'RESPONSE_FIELD_REMOVED',
      'FIELD_TYPE_CHANGED',
      'REQUEST_REQUIRED_ADDED',
      'ENUM_VALUE_REMOVED'
    ])
  );

  assert.ok(
    result.breakingChanges.some(
      (c) => c.code === 'RESPONSE_FIELD_REMOVED' && c.path.includes('paymentId')
    )
  );
  assert.ok(
    result.breakingChanges.some(
      (c) => c.code === 'FIELD_TYPE_CHANGED' && c.path.includes('amount')
    )
  );
  assert.ok(
    result.breakingChanges.some(
      (c) => c.code === 'REQUEST_REQUIRED_ADDED' && c.path.includes('merchantTaxId')
    )
  );
  assert.ok(
    result.breakingChanges.some(
      (c) => c.code === 'ENUM_VALUE_REMOVED' && c.path.includes('status') && c.detail.includes('EXPIRED')
    )
  );
});

test('CT-03: removing an existing endpoint is caught as ENDPOINT_REMOVED', () => {
  const v1 = loadContract('wallet-abc-openapi.v1.json');
  const candidate = structuredClone(v1);
  delete candidate.paths['/webhooks/wallet-abc'];

  const result = diffContracts(v1, candidate);

  assert.equal(result.compatible, false);
  assert.equal(result.breakingChanges.length, 1);
  assert.equal(result.breakingChanges[0].code, 'ENDPOINT_REMOVED');
  assert.equal(result.breakingChanges[0].path, 'POST /webhooks/wallet-abc');
});

// ---------------------------------------------------------------------------
// Part B: Third-Party Fault Injection & Webhook Reconciliation (FI-01 .. FI-06)
// ---------------------------------------------------------------------------

test('FI-01: timeout_after_commit recovers exact paymentId via status query with ZERO double-charge', async () => {
  const walletMock = createWalletAbcMock({
    webhookSecret: 'demo-webhook-secret',
    timeoutDelayMs: 220
  });
  const { baseUrl } = await walletMock.start();
  try {
    walletMock.setFaultMode('timeout_after_commit');
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret',
      requestTimeoutMs: 60
    });

    const idempotencyKey = `key-${randomUUID()}`;
    const outcome = await coordinator.createOrReconcileIntent({
      orderId: 'O-101',
      amount: 240000,
      currency: 'VND',
      idempotencyKey
    });

    // Independent oracle on Wallet ABC side: exactly ONE intent committed (zero duplicate intent!)
    const walletIntents = walletMock.getIntents();
    assert.equal(walletIntents.length, 1);
    assert.equal(outcome.recoveredVia, 'status_query_after_timeout');
    assert.equal(outcome.intent.paymentId, walletIntents[0].paymentId);
    assert.equal(coordinator.getOrder('O-101')?.paymentId, walletIntents[0].paymentId);
    assert.equal(coordinator.getOrder('O-101')?.status, 'PENDING_PAYMENT');
  } finally {
    await walletMock.close();
  }
});

test('FI-02: http_502_once retries with the same idempotency key and creates exactly 1 intent', async () => {
  const walletMock = createWalletAbcMock({ webhookSecret: 'demo-webhook-secret' });
  const { baseUrl } = await walletMock.start();
  try {
    walletMock.setFaultMode('http_502_once');
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret',
      requestTimeoutMs: 150
    });

    const outcome = await coordinator.createOrReconcileIntent({
      orderId: 'O-102',
      amount: 240000,
      currency: 'VND',
      idempotencyKey: `key-${randomUUID()}`
    });

    assert.equal(outcome.recoveredVia, 'retry_after_502');
    assert.equal(outcome.attempts, 2);
    assert.equal(walletMock.getIntents().length, 1);
    assert.equal(coordinator.getOrder('O-102')?.paymentId, outcome.intent.paymentId);
  } finally {
    await walletMock.close();
  }
});

test('FI-03: duplicate webhook with same eventId marks order PAID once with exactly 1 ledger entry', async () => {
  const walletMock = createWalletAbcMock({ webhookSecret: 'demo-webhook-secret' });
  const { baseUrl } = await walletMock.start();
  try {
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret'
    });

    const { intent } = await coordinator.createOrReconcileIntent({
      orderId: 'O-103',
      amount: 240000,
      currency: 'VND',
      idempotencyKey: `key-${randomUUID()}`
    });

    const signed = walletMock.signWebhook({
      eventId: 'EVT-DUP-001',
      orderId: 'O-103',
      paymentId: intent.paymentId,
      amount: 240000,
      currency: 'VND',
      status: 'PAID'
    });

    const first = coordinator.receiveWebhook(signed);
    const second = coordinator.receiveWebhook(signed);

    assert.equal(first.status, 200);
    assert.equal(first.body.duplicate, false);
    assert.equal(second.status, 200);
    assert.equal(second.body.duplicate, true);

    assert.equal(coordinator.getOrder('O-103')?.status, 'PAID');
    assert.equal(coordinator.getLedger('O-103').length, 1);
  } finally {
    await walletMock.close();
  }
});

test('FI-04: out-of-order FAILED webhook arriving after PAID is rejected 409 and order stays PAID', async () => {
  const walletMock = createWalletAbcMock({ webhookSecret: 'demo-webhook-secret' });
  const { baseUrl } = await walletMock.start();
  try {
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret'
    });

    const { intent } = await coordinator.createOrReconcileIntent({
      orderId: 'O-104',
      amount: 240000,
      currency: 'VND',
      idempotencyKey: `key-${randomUUID()}`
    });

    const paidEvent = walletMock.signWebhook({
      eventId: 'EVT-PAID-104',
      orderId: 'O-104',
      paymentId: intent.paymentId,
      amount: 240000,
      currency: 'VND',
      status: 'PAID'
    });
    assert.equal(coordinator.receiveWebhook(paidEvent).status, 200);

    const lateFailedEvent = walletMock.signWebhook({
      eventId: 'EVT-FAILED-LATE-104',
      orderId: 'O-104',
      paymentId: intent.paymentId,
      amount: 240000,
      currency: 'VND',
      status: 'FAILED'
    });
    const rejected = coordinator.receiveWebhook(lateFailedEvent);

    assert.equal(rejected.status, 409);
    assert.equal(rejected.body.code, 'invalid_state_transition');
    assert.equal(coordinator.getOrder('O-104')?.status, 'PAID');
    assert.equal(coordinator.getLedger('O-104').length, 1);
  } finally {
    await walletMock.close();
  }
});

test('FI-05: amount mismatch webhook (valid HMAC, 120000 vs 240000) returns 422, keeps PENDING_PAYMENT, logs reconciliation alert', async () => {
  const walletMock = createWalletAbcMock({ webhookSecret: 'demo-webhook-secret' });
  const { baseUrl } = await walletMock.start();
  try {
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret'
    });

    const { intent } = await coordinator.createOrReconcileIntent({
      orderId: 'O-105',
      amount: 240000,
      currency: 'VND',
      idempotencyKey: `key-${randomUUID()}`
    });

    const mismatched = walletMock.signWebhook({
      eventId: 'EVT-MISMATCH-105',
      orderId: 'O-105',
      paymentId: intent.paymentId,
      amount: 120000,
      currency: 'VND',
      status: 'PAID'
    });

    const res = coordinator.receiveWebhook(mismatched);

    assert.equal(res.status, 422);
    assert.equal(res.body.alertCode, 'RECONCILIATION_MISMATCH');
    assert.equal(coordinator.getOrder('O-105')?.status, 'PENDING_PAYMENT');
    assert.equal(coordinator.getLedger('O-105').length, 0);

    const alerts = coordinator.getReconciliationAlerts();
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].code, 'RECONCILIATION_MISMATCH');
    assert.equal(alerts[0].expectedAmount, 240000);
    assert.equal(alerts[0].actualAmount, 120000);
  } finally {
    await walletMock.close();
  }
});

test('FI-06: invalid HMAC signature and expired timestamp (>300s) are rejected 401 without side effects', async () => {
  const walletMock = createWalletAbcMock({ webhookSecret: 'demo-webhook-secret' });
  const { baseUrl } = await walletMock.start();
  try {
    const coordinator = createMiniShopCoordinator({
      walletBaseUrl: baseUrl,
      webhookSecret: 'demo-webhook-secret'
    });

    const { intent } = await coordinator.createOrReconcileIntent({
      orderId: 'O-106',
      amount: 240000,
      currency: 'VND',
      idempotencyKey: `key-${randomUUID()}`
    });

    const now = Math.floor(Date.now() / 1000);
    const validSigned = walletMock.signWebhook(
      {
        eventId: 'EVT-SEC-106',
        orderId: 'O-106',
        paymentId: intent.paymentId,
        amount: 240000,
        currency: 'VND',
        status: 'PAID'
      },
      now
    );

    const badSig = coordinator.receiveWebhook({
      rawBody: validSigned.rawBody,
      timestamp: validSigned.timestamp,
      signature: '0'.repeat(64),
      nowSeconds: now
    });
    assert.equal(badSig.status, 401);
    assert.equal(badSig.body.code, 'invalid_signature');

    const expiredTimestamp = now - 600;
    const expiredSigned = walletMock.signWebhook(
      {
        eventId: 'EVT-SEC-106-EXPIRED',
        orderId: 'O-106',
        paymentId: intent.paymentId,
        amount: 240000,
        currency: 'VND',
        status: 'PAID'
      },
      expiredTimestamp
    );
    const expiredRes = coordinator.receiveWebhook({
      ...expiredSigned,
      nowSeconds: now
    });
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredRes.body.code, 'invalid_timestamp');

    assert.equal(coordinator.getOrder('O-106')?.status, 'PENDING_PAYMENT');
    assert.equal(coordinator.getLedger('O-106').length, 0);
  } finally {
    await walletMock.close();
  }
});

test('FI-07: concurrent Promise.all with same idempotency key rejects in-flight duplicate 409 and commits exactly 1 intent', async () => {
  const walletMock = createWalletAbcMock({
    webhookSecret: 'demo-webhook-secret',
    processingDelayMs: 80
  });
  const { baseUrl } = await walletMock.start();
  try {
    walletMock.setFaultMode('in_flight_delay');
    const idempotencyKey = `key-${randomUUID()}`;
    const payload = JSON.stringify({ orderId: 'O-107', amount: 240000, currency: 'VND' });
    const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey };

    const [firstRes, secondRes] = await Promise.all([
      fetch(`${baseUrl}/payments/intents`, { method: 'POST', headers, body: payload }),
      fetch(`${baseUrl}/payments/intents`, { method: 'POST', headers, body: payload })
    ]);

    const statuses = [firstRes.status, secondRes.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const firstBody = await firstRes.json();
    const secondBody = await secondRes.json();
    const createdBody = firstRes.status === 201 ? firstBody : secondBody;
    const conflictBody = firstRes.status === 409 ? firstBody : secondBody;

    assert.equal(conflictBody.code, 'idempotency_in_flight');
    assert.ok(typeof createdBody.paymentId === 'string' && createdBody.paymentId.startsWith('PAY-'));

    // Safe replay after completion returns the exact same paymentId.
    const replayRes = await fetch(`${baseUrl}/payments/intents`, { method: 'POST', headers, body: payload });
    assert.equal(replayRes.status, 201);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.paymentId, createdBody.paymentId);

    // Independent oracle on Wallet ABC side: strictly ONE intent committed.
    const walletIntents = walletMock.getIntents();
    assert.equal(walletIntents.length, 1);
    assert.equal(walletIntents[0].paymentId, createdBody.paymentId);
  } finally {
    await walletMock.close();
  }
});
