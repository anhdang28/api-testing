import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 1, // Ví dụ dùng stock chung; môi trường thật nên cấp dữ liệu riêng cho từng worker.
  retries: 0,
  reporter: 'list',
  webServer: process.env.USE_DEMO_SERVER === '1' ? {
    command: 'node demo-server.mjs',
    url: 'http://127.0.0.1:3000/health',
    reuseExistingServer: false,
    timeout: 10_000
  } : undefined,
  use: {
    baseURL: process.env.API_BASE_URL ?? 'http://127.0.0.1:3000',
    extraHTTPHeaders: { Accept: 'application/json' }
  }
});
