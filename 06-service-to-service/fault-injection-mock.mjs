import http from 'node:http';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const VALID_FAULT_MODES = new Set(['normal', 'timeout_after_commit', 'http_502_once', 'in_flight_delay']);
const REPLAY_WINDOW_SECONDS = 300;

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

/**
 * Controllable Wallet ABC HTTP mock server for third-party fault injection testing.
 * Supports modes: 'normal', 'timeout_after_commit', 'http_502_once', 'in_flight_delay'.
 */
export function createWalletAbcMock({
  webhookSecret = 'demo-webhook-secret',
  timeoutDelayMs = 250,
  processingDelayMs = 80
} = {}) {
  let faultMode = 'normal';
  const intentsByKey = new Map();
  const intentsByPaymentId = new Map();
  const inFlightKeys = new Set();
  const http502ConsumedKeys = new Set();
  const activeTimers = new Set();
  const activeSockets = new Set();

  function waitMs(ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        activeTimers.delete(timer);
        resolve();
      }, ms);
      activeTimers.add(timer);
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'POST' && url.pathname === '/payments/intents') {
      const idempotencyKey = req.headers['idempotency-key'];
      if (!idempotencyKey || typeof idempotencyKey !== 'string') {
        return sendJson(res, 400, { code: 'missing_idempotency_key' });
      }

      let body;
      try {
        const raw = await readRequestBody(req);
        body = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, { code: 'invalid_json' });
      }

      if (
        !body ||
        typeof body !== 'object' ||
        typeof body.orderId !== 'string' ||
        !Number.isInteger(body.amount) ||
        typeof body.currency !== 'string'
      ) {
        return sendJson(res, 422, { code: 'invalid_body' });
      }

      if (faultMode === 'http_502_once' && !http502ConsumedKeys.has(idempotencyKey)) {
        http502ConsumedKeys.add(idempotencyKey);
        return sendJson(res, 502, { code: 'upstream_bad_gateway' });
      }

      if (inFlightKeys.has(idempotencyKey)) {
        return sendJson(res, 409, { code: 'idempotency_in_flight' });
      }

      let intent = intentsByKey.get(idempotencyKey);
      if (intent) {
        if (
          intent.orderId !== body.orderId ||
          intent.amount !== body.amount ||
          intent.currency !== body.currency
        ) {
          return sendJson(res, 409, { code: 'idempotency_conflict' });
        }
      } else {
        if (faultMode === 'in_flight_delay') {
          inFlightKeys.add(idempotencyKey);
          try {
            await waitMs(processingDelayMs);
          } finally {
            inFlightKeys.delete(idempotencyKey);
          }
        }
        // Commit intent into Wallet ABC state FIRST (critical for timeout_after_commit simulation).
        intent = {
          paymentId: `PAY-${randomUUID().slice(0, 8)}`,
          orderId: body.orderId,
          amount: body.amount,
          currency: body.currency,
          status: 'PENDING',
          idempotencyKey,
          createdAt: new Date().toISOString()
        };
        intentsByKey.set(idempotencyKey, intent);
        intentsByPaymentId.set(intent.paymentId, intent);
      }

      if (faultMode === 'timeout_after_commit') {
        const timer = setTimeout(() => {
          activeTimers.delete(timer);
          sendJson(res, 201, intent);
        }, timeoutDelayMs);
        activeTimers.add(timer);
        req.on('close', () => {
          if (activeTimers.has(timer)) {
            clearTimeout(timer);
            activeTimers.delete(timer);
          }
        });
        return;
      }

      return sendJson(res, 201, intent);
    }

    if (req.method === 'GET' && url.pathname.startsWith('/payments/intents/')) {
      const lookupKey = decodeURIComponent(url.pathname.slice('/payments/intents/'.length));
      const intent = intentsByKey.get(lookupKey) ?? intentsByPaymentId.get(lookupKey);
      if (!intent) {
        return sendJson(res, 404, { code: 'intent_not_found' });
      }
      return sendJson(res, 200, intent);
    }

    return sendJson(res, 404, { code: 'not_found' });
  });

  server.on('connection', (socket) => {
    activeSockets.add(socket);
    socket.on('close', () => activeSockets.delete(socket));
  });

  return {
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
          server.off('error', reject);
          resolve();
        });
      });
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      return { port, baseUrl: `http://127.0.0.1:${port}` };
    },

    async close() {
      for (const timer of activeTimers) {
        clearTimeout(timer);
      }
      activeTimers.clear();
      for (const socket of activeSockets) {
        socket.destroy();
      }
      activeSockets.clear();
      if (!server.listening) return;
      await new Promise((resolve) => server.close(() => resolve()));
    },

    setFaultMode(mode) {
      if (!VALID_FAULT_MODES.has(mode)) {
        throw new Error(`Unsupported fault mode: ${mode}`);
      }
      faultMode = mode;
      http502ConsumedKeys.clear();
    },

    getIntents() {
      return [...intentsByKey.values()].map((intent) => ({ ...intent }));
    },

    signWebhook(payload, timestamp = Math.floor(Date.now() / 1000)) {
      const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload);
      const signature = createHmac('sha256', webhookSecret)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      return {
        rawBody,
        timestamp,
        signature,
        headers: {
          'X-Wallet-Timestamp': String(timestamp),
          'X-Wallet-Signature': signature
        }
      };
    }
  };
}

/**
 * Resilient MiniShop service-to-service coordinator:
 * - Recovers from 502 via idempotent retry.
 * - Recovers from timeout_after_commit by querying Wallet status BEFORE creating any new intent.
 * - Verifies HMAC-SHA256 + 300s replay window, amount/currency matching, eventId deduplication,
 *   and payment state machine transitions on incoming webhooks.
 */
export function createMiniShopCoordinator({
  walletBaseUrl,
  webhookSecret = 'demo-webhook-secret',
  requestTimeoutMs = 80,
  maxRetries = 2
} = {}) {
  const orders = new Map();
  const ledger = [];
  const processedEvents = new Map();
  const reconciliationAlerts = [];

  async function queryIntentByKey(idempotencyKey) {
    const response = await fetch(
      `${walletBaseUrl}/payments/intents/${encodeURIComponent(idempotencyKey)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(Math.max(requestTimeoutMs * 5, 500))
      }
    );
    if (response.status === 200) {
      return response.json();
    }
    if (response.status === 404) {
      return null;
    }
    throw new Error(`Unexpected status during reconciliation query: ${response.status}`);
  }

  return {
    async createOrReconcileIntent({ orderId, amount, currency = 'VND', idempotencyKey }) {
      let order = orders.get(orderId);
      if (!order) {
        order = {
          orderId,
          amount,
          currency,
          status: 'PENDING_PAYMENT',
          paymentId: null,
          idempotencyKey
        };
        orders.set(orderId, order);
      }

      let lastError = null;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          const response = await fetch(`${walletBaseUrl}/payments/intents`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey
            },
            body: JSON.stringify({ orderId, amount, currency }),
            signal: AbortSignal.timeout(requestTimeoutMs)
          });

          if (response.status === 200 || response.status === 201) {
            const intent = await response.json();
            order.paymentId = intent.paymentId;
            return {
              intent,
              recoveredVia: attempt > 0 ? 'retry_after_502' : 'direct',
              attempts: attempt + 1
            };
          }

          if (response.status === 502 || response.status === 503) {
            lastError = new Error(`Upstream temporary error ${response.status}`);
            continue;
          }

          const errorBody = await response.json().catch(() => ({}));
          throw new Error(`Wallet rejected intent (${response.status}): ${errorBody.code ?? 'unknown'}`);
        } catch (err) {
          const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
          if (!isTimeout) {
            throw err;
          }

          // Timeout is NEVER proof of failure: query Wallet ABC by idempotency key FIRST.
          const existing = await queryIntentByKey(idempotencyKey);
          if (existing) {
            order.paymentId = existing.paymentId;
            return {
              intent: existing,
              recoveredVia: 'status_query_after_timeout',
              attempts: attempt + 1
            };
          }
          lastError = err;
        }
      }

      throw lastError ?? new Error('Unable to create or reconcile payment intent');
    },

    receiveWebhook({
      rawBody,
      signature,
      timestamp,
      nowSeconds = Math.floor(Date.now() / 1000)
    }) {
      const tsNumber = Number(timestamp);
      if (
        !Number.isInteger(tsNumber) ||
        Math.abs(nowSeconds - tsNumber) > REPLAY_WINDOW_SECONDS
      ) {
        return { status: 401, body: { code: 'invalid_timestamp' } };
      }

      if (typeof rawBody !== 'string' || typeof signature !== 'string') {
        return { status: 401, body: { code: 'invalid_signature' } };
      }

      const expected = createHmac('sha256', webhookSecret)
        .update(`${tsNumber}.${rawBody}`)
        .digest('hex');

      const receivedBuf = Buffer.from(signature, 'utf8');
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (
        receivedBuf.length !== expectedBuf.length ||
        !timingSafeEqual(receivedBuf, expectedBuf)
      ) {
        return { status: 401, body: { code: 'invalid_signature' } };
      }

      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return { status: 400, body: { code: 'invalid_json' } };
      }

      if (
        !payload ||
        typeof payload !== 'object' ||
        typeof payload.eventId !== 'string' ||
        typeof payload.orderId !== 'string' ||
        typeof payload.paymentId !== 'string' ||
        !Number.isInteger(payload.amount) ||
        typeof payload.currency !== 'string' ||
        typeof payload.status !== 'string'
      ) {
        return { status: 422, body: { code: 'invalid_payload' } };
      }

      const payloadHash = createHash('sha256').update(rawBody).digest('hex');
      const seen = processedEvents.get(payload.eventId);
      if (seen) {
        if (seen.payloadHash !== payloadHash) {
          return { status: 409, body: { code: 'event_id_conflict' } };
        }
        return {
          status: 200,
          body: { received: true, duplicate: true, eventId: payload.eventId }
        };
      }

      const order = orders.get(payload.orderId);
      if (!order) {
        return { status: 404, body: { code: 'order_not_found' } };
      }

      if (payload.amount !== order.amount || payload.currency !== order.currency) {
        const alert = {
          code: 'RECONCILIATION_MISMATCH',
          orderId: order.orderId,
          eventId: payload.eventId,
          paymentId: payload.paymentId,
          expectedAmount: order.amount,
          actualAmount: payload.amount,
          expectedCurrency: order.currency,
          actualCurrency: payload.currency,
          createdAt: new Date().toISOString()
        };
        reconciliationAlerts.push(alert);
        return {
          status: 422,
          body: { code: 'reconciliation_mismatch', alertCode: 'RECONCILIATION_MISMATCH' }
        };
      }

      // Enforce payment state machine: terminal PAID state cannot regress to FAILED/EXPIRED/PENDING.
      if (order.status === 'PAID' && payload.status !== 'PAID') {
        return {
          status: 409,
          body: {
            code: 'invalid_state_transition',
            currentStatus: order.status,
            incomingStatus: payload.status
          }
        };
      }

      if (
        (order.status === 'FAILED' || order.status === 'EXPIRED') &&
        payload.status !== order.status
      ) {
        return {
          status: 409,
          body: {
            code: 'invalid_state_transition',
            currentStatus: order.status,
            incomingStatus: payload.status
          }
        };
      }

      order.status = payload.status;
      order.paymentId = payload.paymentId;

      if (payload.status === 'PAID') {
        ledger.push({
          eventId: payload.eventId,
          orderId: payload.orderId,
          paymentId: payload.paymentId,
          amount: payload.amount,
          currency: payload.currency,
          status: 'PAID',
          recordedAt: new Date().toISOString()
        });
      }

      processedEvents.set(payload.eventId, { payloadHash });

      return {
        status: 200,
        body: {
          received: true,
          duplicate: false,
          eventId: payload.eventId,
          orderStatus: order.status
        }
      };
    },

    getOrder(orderId) {
      const order = orders.get(orderId);
      return order ? { ...order } : null;
    },

    getLedger(orderId) {
      const rows = orderId ? ledger.filter((row) => row.orderId === orderId) : ledger;
      return rows.map((row) => ({ ...row }));
    },

    getReconciliationAlerts() {
      return reconciliationAlerts.map((alert) => ({ ...alert }));
    }
  };
}
