import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { cartWithItem, login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('INV-RACE-01: two buyers race for the last two units in stock', async ({ request }) => {
  const a = await login(request, 'buyer');
  const b = await login(request, 'other');
  const admin = await login(request, 'admin');
  const cartA = await cartWithItem(request, a.headers, 2);
  const cartB = await cartWithItem(request, b.headers, 2);
  const [one, two] = await Promise.all([
    request.post('/orders', { headers: { ...a.headers, 'Idempotency-Key': randomUUID() }, data: { cartId: cartA } }),
    request.post('/orders', { headers: { ...b.headers, 'Idempotency-Key': randomUUID() }, data: { cartId: cartB } })
  ]);
  expect([one.status(), two.status()].sort()).toEqual([201, 409]);
  const winner = one.status() === 201 ? { response: one, headers: a.headers } : { response: two, headers: b.headers };
  const { orderId } = await winner.response.json() as { orderId: string };
  try {
    const stock = await request.get('/inventory/SKU-RED', { headers: a.headers });
    expect((await stock.json()).availableQty).toBe(0);
    const audit = await request.get('/qa/orders', { headers: admin.headers });
    expect((await audit.json()).total).toBe(1);
  } finally {
    expect((await request.post(`/orders/${orderId}/cancel`, { headers: winner.headers })).status()).toBe(200);
  }
});

test('ORD-IDEM-RACE-01: concurrent Promise.all with same Idempotency-Key creates one order and deducts stock once', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const admin = await login(request, 'admin');
  const cartId = await cartWithItem(request, buyer.headers, 2);
  const options = {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() },
    data: { cartId }
  };

  const [one, two] = await Promise.all([
    request.post('/orders', options),
    request.post('/orders', options)
  ]);

  expect(one.status()).toBe(201);
  expect(two.status()).toBe(201);
  const bodyOne = await one.json() as { orderId: string; totalAmount: number };
  const bodyTwo = await two.json() as { orderId: string; totalAmount: number };
  expect(bodyTwo.orderId).toBe(bodyOne.orderId);

  try {
    const audit = await request.get(`/qa/orders?cartId=${cartId}`, { headers: admin.headers });
    expect(audit.status()).toBe(200);
    const audited = await audit.json() as { total: number; data: { orderId: string }[] };
    expect(audited.total).toBe(1);
    expect(audited.data[0].orderId).toBe(bodyOne.orderId);

    const stock = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
    expect(stock.status()).toBe(200);
    expect((await stock.json()).availableQty).toBe(0);
  } finally {
    const cancel = await request.post(`/orders/${bodyOne.orderId}/cancel`, { headers: buyer.headers });
    expect(cancel.status()).toBe(200);
    const restored = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
    expect((await restored.json()).availableQty).toBe(2);
  }
});
