// Contract smoke runs without opening a local port; useful in restricted sandboxes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createHmac, randomUUID } from 'node:crypto';
import { handleRequest } from './demo-server.mjs';

async function call(method, url, body, headers = {}) {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Readable.from(raw ? [raw] : []);
  req.method = method;
  req.url = url;
  req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const res = {
    status: 0,
    writeHead(status) { this.status = status; },
    end(value) { this.body = JSON.parse(value); }
  };
  await handleRequest(req, res);
  return res;
}
async function auth(email) {
  const r = await call('POST', '/auth/login', { email, password: 'demo-only-password' });
  assert.equal(r.status, 200);
  return { Authorization: `Bearer ${r.body.accessToken}` };
}
async function reset() {
  const admin = await auth('admin@example.test');
  assert.equal((await call('POST', '/qa/reset', {}, admin)).status, 200);
}
async function cart(headers, quantity = 2) {
  const r = await call('POST', '/carts', {}, headers);
  assert.equal(r.status, 201);
  assert.equal((await call('POST', `/carts/${r.body.cartId}/items`, { sku: 'SKU-RED', quantity }, headers)).status, 200);
  return r.body.cartId;
}

test('checkout retry: one order, stock decremented once, cleanup restores stock', async () => {
  await reset();
  const buyer = await auth('buyer@example.test');
  const admin = await auth('admin@example.test');
  const cartId = await cart(buyer);
  const headers = { ...buyer, 'Idempotency-Key': randomUUID() };
  const first = await call('POST', '/orders', { cartId }, headers);
  const retry = await call('POST', '/orders', { cartId }, headers);
  assert.equal(first.status, 201);
  assert.equal(retry.body.orderId, first.body.orderId);
  const audited = await call('GET', `/qa/orders?cartId=${cartId}`, undefined, admin);
  assert.equal(audited.body.total, 1);
  assert.equal((await call('GET', '/inventory/SKU-RED', undefined, buyer)).body.availableQty, 0);
  assert.equal((await call('POST', `/orders/${first.body.orderId}/cancel`, {}, buyer)).status, 200);
  assert.equal((await call('GET', '/inventory/SKU-RED', undefined, buyer)).body.availableQty, 2);
});

test('webhook: invalid signature has no effect; duplicate event has one ledger entry', async () => {
  await reset();
  const buyer = await auth('buyer@example.test');
  const admin = await auth('admin@example.test');
  const cartId = await cart(buyer);
  const created = await call('POST', '/orders', { cartId }, { ...buyer, 'Idempotency-Key': randomUUID() });
  const orderId = created.body.orderId;
  const raw = JSON.stringify({ eventId: randomUUID(), orderId, amount: 240000, currency: 'VND', status: 'PAID' });
  const timestamp = Math.floor(Date.now() / 1000);
  assert.equal((await call('POST', '/webhooks/wallet-abc', raw, { 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': 'bad' })).status, 401);
  const expired = timestamp - 3600;
  const expiredSignature = createHmac('sha256', 'demo-webhook-secret').update(`${expired}.${raw}`).digest('hex');
  assert.equal((await call('POST', '/webhooks/wallet-abc', raw, { 'X-Wallet-Timestamp': String(expired), 'X-Wallet-Signature': expiredSignature })).status, 401);
  assert.equal((await call('GET', `/orders/${orderId}`, undefined, buyer)).body.status, 'PENDING_PAYMENT');
  const signature = createHmac('sha256', 'demo-webhook-secret').update(`${timestamp}.${raw}`).digest('hex');
  const signed = { 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': signature };
  assert.equal((await call('POST', '/webhooks/wallet-abc', raw, signed)).status, 200);
  assert.equal((await call('POST', '/webhooks/wallet-abc', raw, signed)).body.duplicate, true);
  assert.equal((await call('GET', `/orders/${orderId}`, undefined, buyer)).body.status, 'PAID');
  assert.equal((await call('GET', `/qa/payments?orderId=${orderId}`, undefined, admin)).body.total, 1);
});

test('authorization: another buyer cannot read an order; refreshed token revokes old token', async () => {
  await reset();
  const buyerLogin = await call('POST', '/auth/login', { email: 'buyer@example.test', password: 'demo-only-password' });
  const buyer = { Authorization: `Bearer ${buyerLogin.body.accessToken}` };
  const other = await auth('other@example.test');
  const cartId = await cart(buyer, 1);
  const created = await call('POST', '/orders', { cartId }, { ...buyer, 'Idempotency-Key': randomUUID() });
  assert.equal((await call('GET', `/orders/${created.body.orderId}`, undefined, other)).status, 404);
  assert.equal((await call('POST', `/orders/${created.body.orderId}/cancel`, {}, buyer)).status, 200);
  const refreshed = await call('POST', '/auth/refresh', { refreshToken: buyerLogin.body.refreshToken });
  assert.equal(refreshed.status, 200);
  assert.equal((await call('GET', '/inventory/SKU-RED', undefined, buyer)).status, 401);
  assert.equal((await call('POST', '/auth/refresh', { refreshToken: buyerLogin.body.refreshToken })).status, 401);
});

test('concurrent checkout: only one buyer gets the last two units', async () => {
  await reset();
  const a = await auth('buyer@example.test');
  const b = await auth('other@example.test');
  const admin = await auth('admin@example.test');
  const cartA = await cart(a);
  const cartB = await cart(b);
  const [one, two] = await Promise.all([
    call('POST', '/orders', { cartId: cartA }, { ...a, 'Idempotency-Key': randomUUID() }),
    call('POST', '/orders', { cartId: cartB }, { ...b, 'Idempotency-Key': randomUUID() })
  ]);
  assert.deepEqual([one.status, two.status].sort(), [201, 409]);
  assert.equal((await call('GET', '/qa/orders', undefined, admin)).body.total, 1);
  assert.equal((await call('GET', '/inventory/SKU-RED', undefined, a)).body.availableQty, 0);
  const winner = one.status === 201 ? { response: one, headers: a } : { response: two, headers: b };
  assert.equal((await call('POST', `/orders/${winner.response.body.orderId}/cancel`, {}, winner.headers)).status, 200);
});

test('invalid JSON roots return stable errors without internal messages', async () => {
  await reset();
  const nullLogin = await call('POST', '/auth/login', 'null');
  assert.equal(nullLogin.status, 422);
  assert.deepEqual(nullLogin.body, { code: 'invalid_body' });
  const arrayRefresh = await call('POST', '/auth/refresh', '[]');
  assert.equal(arrayRefresh.status, 422);
  assert.deepEqual(arrayRefresh.body, { code: 'invalid_body' });
  const malformed = await call('POST', '/auth/login', '{broken');
  assert.equal(malformed.status, 400);
  assert.deepEqual(malformed.body, { code: 'invalid_json' });
});
