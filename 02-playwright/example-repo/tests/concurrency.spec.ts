import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { cartWithItem, login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('INV-RACE-01: hai buyer tranh hai sản phẩm còn lại', async ({ request }) => {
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
