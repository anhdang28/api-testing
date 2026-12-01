import { expect, type APIRequestContext } from '@playwright/test';

type Role = 'buyer' | 'other' | 'admin';
const demo = process.env.USE_DEMO_SERVER === '1';

function credentials(role: Role) {
  const prefix = `QA_${role.toUpperCase()}`;
  const email = process.env[`${prefix}_EMAIL`] ?? (demo ? `${role === 'buyer' ? 'buyer' : role}@example.test` : undefined);
  const password = process.env[`${prefix}_PASSWORD`] ?? (demo ? 'demo-only-password' : undefined);
  if (!email || !password) throw new Error(`Set ${prefix}_EMAIL and ${prefix}_PASSWORD`);
  return { email, password };
}

export async function login(request: APIRequestContext, role: Role) {
  const response = await request.post('/auth/login', { data: credentials(role) });
  expect(response.status()).toBe(200);
  const body = await response.json() as { accessToken: string; refreshToken: string };
  expect(body.accessToken).toBeTruthy();
  return { headers: { Authorization: `Bearer ${body.accessToken}` }, ...body };
}

export async function resetDemo(request: APIRequestContext) {
  if (!demo) return;
  const admin = await login(request, 'admin');
  const response = await request.post('/qa/reset', { headers: admin.headers });
  expect(response.status()).toBe(200);
}

export async function cartWithItem(request: APIRequestContext, headers: Record<string, string>, quantity = 2) {
  const created = await request.post('/carts', { headers, data: {} });
  expect(created.status()).toBe(201);
  const { cartId } = await created.json() as { cartId: string };
  const added = await request.post(`/carts/${cartId}/items`, { headers, data: { sku: 'SKU-RED', quantity } });
  expect(added.status()).toBe(200);
  return cartId;
}
