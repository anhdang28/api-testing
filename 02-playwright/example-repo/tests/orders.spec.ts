import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { cartWithItem, login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('ORD-IDEM-01: retry with same key creates one order and deducts stock once', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const admin = await login(request, 'admin');
  const stockBefore = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
  expect(stockBefore.status()).toBe(200);
  const startingQty = (await stockBefore.json()).availableQty as number;
  expect(startingQty).toBeGreaterThanOrEqual(2);
  const cartId = await cartWithItem(request, buyer.headers);
  const options = { headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() }, data: { cartId } };

  let orderId: string | undefined;
  try {
    const first = await request.post('/orders', options);
    expect(first.status()).toBe(201);
    const created = await first.json() as { orderId: string; status: string; totalAmount: number };
    orderId = created.orderId;
    expect(created.status).toBe('PENDING_PAYMENT');
    expect(created.totalAmount).toBe(240_000);

    const retry = await request.post('/orders', options);
    expect(retry.status()).toBe(201); // MiniShop demo contract.
    expect((await retry.json()).orderId).toBe(orderId);

    const read = await request.get(`/orders/${orderId}`, { headers: buyer.headers });
    expect(read.status()).toBe(200);
    expect((await read.json()).orderId).toBe(orderId);

    // Independent admin oracle: the same ID in two responses is not enough.
    const audit = await request.get(`/qa/orders?cartId=${cartId}`, { headers: admin.headers });
    expect(audit.status()).toBe(200);
    const audited = await audit.json() as { total: number; data: { orderId: string }[] };
    expect(audited.total).toBe(1);
    expect(audited.data[0].orderId).toBe(orderId);

    const stockAfter = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
    expect(stockAfter.status()).toBe(200);
    expect((await stockAfter.json()).availableQty).toBe(startingQty - 2);
  } finally {
    // If the first response was lost before orderId was parsed, this cannot clean up.
    // A real environment needs lookup by cart/key and a sandbox cleanup job.
    if (orderId) {
      const cancel = await request.post(`/orders/${orderId}/cancel`, { headers: buyer.headers, data: {} });
      expect(cancel.status()).toBe(200);
      const restored = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
      expect(restored.status()).toBe(200);
      expect((await restored.json()).availableQty).toBe(startingQty);
    }
  }
});

test('ORD-IDEM-02: reusing same key with a different cart is rejected without reserving extra stock', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const admin = await login(request, 'admin');
  const firstCart = await cartWithItem(request, buyer.headers, 1);
  const secondCart = await cartWithItem(request, buyer.headers, 1);
  const headers = { ...buyer.headers, 'Idempotency-Key': randomUUID() };
  const first = await request.post('/orders', { headers, data: { cartId: firstCart } });
  expect(first.status()).toBe(201);
  const { orderId } = await first.json() as { orderId: string };
  try {
    const conflict = await request.post('/orders', { headers, data: { cartId: secondCart } });
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBe('idempotency_conflict');
    const audit = await request.get(`/qa/orders?cartId=${secondCart}`, { headers: admin.headers });
    expect(audit.status()).toBe(200);
    expect((await audit.json()).total).toBe(0);
    const stock = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
    expect((await stock.json()).availableQty).toBe(1);
  } finally {
    expect((await request.post(`/orders/${orderId}/cancel`, { headers: buyer.headers })).status()).toBe(200);
  }
});

test('ORD-BOUND-01: quantity exceeding stock (3 > 2) is rejected at checkout without reserving stock', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const admin = await login(request, 'admin');
  const cartId = await cartWithItem(request, buyer.headers, 3);
  const response = await request.post('/orders', {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() },
    data: { cartId }
  });
  expect(response.status()).toBe(409);
  expect((await response.json()).code).toBe('insufficient_stock');
  const audit = await request.get(`/qa/orders?cartId=${cartId}`, { headers: admin.headers });
  expect((await audit.json()).total).toBe(0);
  const stock = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
  expect((await stock.json()).availableQty).toBe(2);
});

test('ORD-SEC-01: client-supplied totalAmount/status/owner overrides do not alter server-computed order data', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const cartId = await cartWithItem(request, buyer.headers, 2);
  const response = await request.post('/orders', {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() },
    data: { cartId, totalAmount: 1, status: 'PAID', owner: 'U-102' }
  });
  expect(response.status()).toBe(201);
  const created = await response.json() as { orderId: string; status: string; totalAmount: number };
  expect(created.totalAmount).toBe(240_000);
  expect(created.status).toBe('PENDING_PAYMENT');
  try {
    const read = await request.get(`/orders/${created.orderId}`, { headers: buyer.headers });
    expect(read.status()).toBe(200);
    const order = await read.json() as { owner: string; status: string; totalAmount: number };
    expect(order.owner).toBe('U-101');
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.totalAmount).toBe(240_000);
  } finally {
    expect((await request.post(`/orders/${created.orderId}/cancel`, { headers: buyer.headers })).status()).toBe(200);
  }
});
