import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { cartWithItem, login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('AUTH-LIFE-01: refresh thu hồi access và refresh token cũ', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const refresh = await request.post('/auth/refresh', { data: { refreshToken: buyer.refreshToken } });
  expect(refresh.status()).toBe(200);
  const next = await refresh.json() as { accessToken: string; refreshToken: string };
  const oldAccess = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
  expect(oldAccess.status()).toBe(401);
  const reusedRefresh = await request.post('/auth/refresh', { data: { refreshToken: buyer.refreshToken } });
  expect(reusedRefresh.status()).toBe(401);
  const newAccess = await request.get('/inventory/SKU-RED', { headers: { Authorization: `Bearer ${next.accessToken}` } });
  expect(newAccess.status()).toBe(200);
});

test('AUTH-BOLA-01: buyer khác không đọc được order của U-101', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const other = await login(request, 'other');
  const cartId = await cartWithItem(request, buyer.headers, 1);
  const created = await request.post('/orders', {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() }, data: { cartId }
  });
  expect(created.status()).toBe(201);
  const { orderId } = await created.json() as { orderId: string };
  try {
    const forbidden = await request.get(`/orders/${orderId}`, { headers: other.headers });
    expect(forbidden.status()).toBe(404); // MiniShop demo hides resource existence.
    expect((await forbidden.json()).code).toBe('not_found');
    const owner = await request.get(`/orders/${orderId}`, { headers: buyer.headers });
    expect(owner.status()).toBe(200);
  } finally {
    expect((await request.post(`/orders/${orderId}/cancel`, { headers: buyer.headers })).status()).toBe(200);
  }
});

test('AUTH-LOGOUT-01: logout thu hồi access token ngay lập tức', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const logout = await request.post('/auth/logout', { headers: buyer.headers });
  expect(logout.status()).toBe(200);
  const afterLogout = await request.get('/inventory/SKU-RED', { headers: buyer.headers });
  expect(afterLogout.status()).toBe(401);
});

test('AUTH-BOLA-02: buyer khác không thể hủy order của U-101 và trạng thái không đổi', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const other = await login(request, 'other');
  const cartId = await cartWithItem(request, buyer.headers, 1);
  const created = await request.post('/orders', {
    headers: { ...buyer.headers, 'Idempotency-Key': randomUUID() }, data: { cartId }
  });
  expect(created.status()).toBe(201);
  const { orderId } = await created.json() as { orderId: string };
  try {
    const attempt = await request.post(`/orders/${orderId}/cancel`, { headers: other.headers });
    expect(attempt.status()).toBe(404);
    const ownerRead = await request.get(`/orders/${orderId}`, { headers: buyer.headers });
    expect(ownerRead.status()).toBe(200);
    expect((await ownerRead.json()).status).toBe('PENDING_PAYMENT');
  } finally {
    expect((await request.post(`/orders/${orderId}/cancel`, { headers: buyer.headers })).status()).toBe(200);
  }
});
