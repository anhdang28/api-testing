import { test, expect } from '@playwright/test';
import { login, resetDemo } from './support';

test.beforeEach(async ({ request }) => { await resetDemo(request); });

test('CAT-PAGE-01: pageSize ngoài giới hạn bị từ chối', async ({ request }) => {
  const invalid = await request.get('/products?page=1&pageSize=51');
  expect(invalid.status()).toBe(422); // Giới hạn giả định: tối đa 50.
  const body = await invalid.json() as { code?: string };
  expect(body.code).toBe('invalid_page_size');
});

test('CAT-PAGE-02: danh sách hợp lệ có metadata phân trang', async ({ request }) => {
  const response = await request.get('/products?page=1&pageSize=2');
  expect(response.status()).toBe(200);
  const body = await response.json() as { data: unknown[]; page: number; pageSize: number; total: number };
  expect(Array.isArray(body.data)).toBe(true);
  expect(body.data.length).toBeLessThanOrEqual(2);
  expect(body.page).toBe(1);
  expect(body.pageSize).toBe(2);
  expect(body.total).toBeGreaterThanOrEqual(body.data.length);
});

test('CAT-AUTH-01: buyer không thể tạo sản phẩm', async ({ request }) => {
  const buyer = await login(request, 'buyer');
  const response = await request.post('/products', {
    headers: buyer.headers,
    data: { id: 'P-HACK', sku: 'SKU-HACK', name: 'Sai quyền', price: 1 }
  });
  expect(response.status()).toBe(403);
  const read = await request.get('/products/P-HACK');
  expect(read.status()).toBe(404); // Side effect oracle.
});

test('CAT-NOTFOUND-01: id sản phẩm không tồn tại', async ({ request }) => {
  const response = await request.get('/products/P-NO-SUCH');
  expect(response.status()).toBe(404);
  expect((await response.json()).code).toBe('not_found');
});
