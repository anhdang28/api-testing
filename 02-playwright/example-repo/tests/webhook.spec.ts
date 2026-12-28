import { createHmac, randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { cartWithItem, login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('PAY-WEBHOOK-03: invalid signature is blocked; duplicate callback records ledger once', async ({ request }) => {
  if (process.env.USE_DEMO_SERVER !== '1') test.skip(true, 'Needs a wallet sandbox signing fixture');
  const buyer = await login(request, 'buyer');
  const admin = await login(request, 'admin');
  const cartId = await cartWithItem(request, buyer.headers);
  const orderResponse = await request.post('/orders', {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() }, data: { cartId }
  });
  expect(orderResponse.status()).toBe(201);
  const { orderId } = await orderResponse.json() as { orderId: string };
  const raw = JSON.stringify({ eventId: randomUUID(), orderId, amount: 240000, currency: 'VND', status: 'PAID' });
  const timestamp = Math.floor(Date.now() / 1000);

  const forged = await request.post('/webhooks/wallet-abc', {
    headers: { 'Content-Type': 'application/json', 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': 'bad' }, data: raw
  });
  expect(forged.status()).toBe(401);
  const expiredTimestamp = timestamp - 3600;
  const expiredSignature = createHmac('sha256', 'demo-webhook-secret').update(`${expiredTimestamp}.${raw}`).digest('hex');
  const expired = await request.post('/webhooks/wallet-abc', {
    headers: { 'Content-Type': 'application/json', 'X-Wallet-Timestamp': String(expiredTimestamp), 'X-Wallet-Signature': expiredSignature }, data: raw
  });
  expect(expired.status()).toBe(401);
  const before = await request.get(`/orders/${orderId}`, { headers: buyer.headers });
  expect((await before.json()).status).toBe('PENDING_PAYMENT');

  const wrongAmountRaw = JSON.stringify({ eventId: randomUUID(), orderId, amount: 1, currency: 'VND', status: 'PAID' });
  const wrongAmountSignature = createHmac('sha256', 'demo-webhook-secret').update(`${timestamp}.${wrongAmountRaw}`).digest('hex');
  const mismatch = await request.post('/webhooks/wallet-abc', {
    headers: { 'Content-Type': 'application/json', 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': wrongAmountSignature },
    data: wrongAmountRaw
  });
  expect(mismatch.status()).toBe(409);
  expect((await mismatch.json()).code).toBe('payment_mismatch');

  const signature = createHmac('sha256', 'demo-webhook-secret').update(`${timestamp}.${raw}`).digest('hex');
  const options = { headers: { 'Content-Type': 'application/json', 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': signature }, data: raw };
  const first = await request.post('/webhooks/wallet-abc', options);
  const second = await request.post('/webhooks/wallet-abc', options);
  expect(first.status()).toBe(200);
  expect(second.status()).toBe(200);
  expect((await second.json()).duplicate).toBe(true);
  const changedRaw = raw.replace('"amount":240000', '"amount":1');
  const changedSignature = createHmac('sha256', 'demo-webhook-secret').update(`${timestamp}.${changedRaw}`).digest('hex');
  const conflict = await request.post('/webhooks/wallet-abc', {
    headers: { 'Content-Type': 'application/json', 'X-Wallet-Timestamp': String(timestamp), 'X-Wallet-Signature': changedSignature },
    data: changedRaw
  });
  expect(conflict.status()).toBe(409);
  expect((await conflict.json()).code).toBe('event_conflict');
  const order = await request.get(`/orders/${orderId}`, { headers: buyer.headers });
  expect((await order.json()).status).toBe('PAID');
  const ledger = await request.get(`/qa/payments?orderId=${orderId}`, { headers: admin.headers });
  expect(ledger.status()).toBe(200);
  const entries = await ledger.json() as { total: number; data: { amount: number; currency: string }[] };
  expect(entries.total).toBe(1);
  expect(entries.data[0]).toMatchObject({ amount: 240000, currency: 'VND' });

  // State transition guard: PAID order cannot be cancelled via buyer cancel endpoint.
  const cancelPaid = await request.post(`/orders/${orderId}/cancel`, { headers: buyer.headers });
  expect(cancelPaid.status()).toBe(409);
  expect((await cancelPaid.json()).code).toBe('invalid_order_state');
  const stockAfterCancelAttempt = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
  expect((await stockAfterCancelAttempt.json()).availableQty).toBe(0);
});
