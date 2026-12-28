// MiniShop is an in-memory teaching fixture, not a production server.
// Reset state by restarting the process. Every credential below is demo-only.
import http from 'node:http';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const port = Number(process.env.PORT || 3000);
const webhookSecret = process.env.DEMO_WEBHOOK_SECRET || 'demo-webhook-secret';
const users = new Map([
  ['buyer@example.test', { password: 'demo-only-password', id: 'U-101', role: 'buyer' }],
  ['other@example.test', { password: 'demo-only-password', id: 'U-102', role: 'buyer' }],
  ['admin@example.test', { password: 'demo-only-password', id: 'U-900', role: 'admin' }]
]);
const products = new Map([['P-RED', { id: 'P-RED', sku: 'SKU-RED', name: 'Red Shirt', price: 120000 }]]);
const inventory = new Map([['SKU-RED', 2]]);
const tokens = new Map();
const carts = new Map();
const orders = new Map();
const idempotency = new Map();
const paymentEvents = new Map();
const paymentLedger = [];

function send(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}
function error(res, status, code) { send(res, status, { code }); }
function userFor(req) {
  const token = (req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
  const session = tokens.get(token);
  return session && session.expiresAt > Date.now() ? session : null;
}
function requireUser(req, res, role) {
  const user = userFor(req);
  if (!user) { error(res, 401, 'unauthorized'); return null; }
  if (role && user.role !== role) { error(res, 403, 'forbidden'); return null; }
  return user;
}
function own(record, user, res) {
  if (!record || (user.role !== 'admin' && record.owner !== user.id)) {
    error(res, 404, 'not_found'); return false;
  }
  return true;
}
async function jsonBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1024 * 1024) throw new Error('body_too_large');
  }
  let body;
  try { body = raw ? JSON.parse(raw) : {}; }
  catch { throw new Error('invalid_json'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid_body');
  return { raw, body };
}
function bodyError(res, e) {
  if (e.message === 'body_too_large') return error(res, 413, 'body_too_large');
  if (e.message === 'invalid_json') return error(res, 400, 'invalid_json');
  if (e.message === 'invalid_body') return error(res, 422, 'invalid_body');
  return error(res, 500, 'internal_error');
}
function sign(timestamp, raw) { return createHmac('sha256', webhookSecret).update(`${timestamp}.${raw}`).digest('hex'); }

export async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = url.pathname;
  const method = req.method;
  if (method === 'GET' && path === '/health') return send(res, 200, { status: 'ok' });

  if (method === 'POST' && path === '/auth/login') {
    try {
      const { body } = await jsonBody(req);
      const user = users.get(body.email);
      if (!user || user.password !== body.password) return error(res, 401, 'invalid_credentials');
      const accessToken = randomUUID();
      const refreshToken = randomUUID();
      tokens.set(accessToken, { id: user.id, role: user.role, expiresAt: Date.now() + 15 * 60_000, refreshToken });
      return send(res, 200, { accessToken, refreshToken, expiresIn: 900 });
    } catch (e) { return bodyError(res, e); }
  }
  if (method === 'POST' && path === '/auth/refresh') {
    try {
      const { body } = await jsonBody(req);
      const prior = [...tokens.entries()].find(([, v]) => v.refreshToken === body.refreshToken);
      if (!prior) return error(res, 401, 'invalid_refresh_token');
      const [oldToken, session] = prior;
      tokens.delete(oldToken);
      const accessToken = randomUUID();
      const refreshToken = randomUUID();
      tokens.set(accessToken, { ...session, expiresAt: Date.now() + 15 * 60_000, refreshToken });
      return send(res, 200, { accessToken, refreshToken, expiresIn: 900 });
    } catch (e) { return bodyError(res, e); }
  }
  if (method === 'POST' && path === '/auth/logout') {
    const user = requireUser(req, res);
    if (!user) return;
    tokens.delete(req.headers.authorization.slice(7));
    return send(res, 200, { loggedOut: true });
  }
  if (method === 'POST' && path === '/qa/reset') {
    if (!requireUser(req, res, 'admin')) return;
    tokens.clear(); carts.clear(); orders.clear(); idempotency.clear(); paymentEvents.clear();
    paymentLedger.length = 0;
    inventory.clear(); inventory.set('SKU-RED', 2);
    for (const key of products.keys()) if (key !== 'P-RED') products.delete(key);
    products.get('P-RED').name = 'Red Shirt'; products.get('P-RED').price = 120000;
    return send(res, 200, { reset: true });
  }

  if (method === 'GET' && path === '/products') {
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
    if (!Number.isInteger(page) || page < 1) return error(res, 422, 'invalid_page');
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return error(res, 422, 'invalid_page_size');
    const all = [...products.values()].sort((a, b) => a.id.localeCompare(b.id));
    return send(res, 200, { data: all.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: all.length });
  }
  const productId = path.match(/^\/products\/([^/]+)$/)?.[1];
  if (method === 'GET' && productId) {
    const product = products.get(productId);
    return product ? send(res, 200, product) : error(res, 404, 'not_found');
  }
  if (method === 'POST' && path === '/products') {
    if (!requireUser(req, res, 'admin')) return;
    try {
      const { body } = await jsonBody(req);
      if (typeof body.id !== 'string' || typeof body.sku !== 'string' || !Number.isInteger(body.price) || body.price <= 0) return error(res, 422, 'invalid_product');
      if (products.has(body.id)) return error(res, 409, 'product_exists');
      const product = { id: body.id, sku: body.sku, name: String(body.name || ''), price: body.price };
      products.set(product.id, product);
      inventory.set(product.sku, 0);
      return send(res, 201, product);
    } catch (e) { return bodyError(res, e); }
  }
  if (method === 'PATCH' && productId) {
    if (!requireUser(req, res, 'admin')) return;
    const product = products.get(productId);
    if (!product) return error(res, 404, 'not_found');
    try {
      const { body } = await jsonBody(req);
      if (body.price !== undefined && (!Number.isInteger(body.price) || body.price <= 0)) return error(res, 422, 'invalid_price');
      if (body.name !== undefined) product.name = String(body.name);
      if (body.price !== undefined) product.price = body.price;
      return send(res, 200, product);
    } catch (e) { return bodyError(res, e); }
  }
  const sku = path.match(/^\/inventory\/([^/]+)$/)?.[1];
  if (method === 'GET' && sku) {
    if (!requireUser(req, res)) return;
    return inventory.has(sku) ? send(res, 200, { sku, availableQty: inventory.get(sku) }) : error(res, 404, 'not_found');
  }

  if (method === 'POST' && path === '/carts') {
    const user = requireUser(req, res);
    if (!user) return;
    const cartId = randomUUID();
    carts.set(cartId, { cartId, owner: user.id, items: new Map() });
    return send(res, 201, { cartId });
  }
  const cartId = path.match(/^\/carts\/([^/]+)$/)?.[1];
  if (method === 'GET' && cartId) {
    const user = requireUser(req, res);
    if (!user) return;
    const cart = carts.get(cartId);
    if (!own(cart, user, res)) return;
    const items = [...cart.items].map(([itemSku, quantity]) => ({ sku: itemSku, quantity }));
    const totalAmount = items.reduce((sum, item) => sum + [...products.values()].find(p => p.sku === item.sku).price * item.quantity, 0);
    return send(res, 200, { cartId, items, totalAmount });
  }
  const cartItemId = path.match(/^\/carts\/([^/]+)\/items$/)?.[1];
  if (method === 'POST' && cartItemId) {
    const user = requireUser(req, res);
    if (!user) return;
    const cart = carts.get(cartItemId);
    if (!own(cart, user, res)) return;
    try {
      const { body } = await jsonBody(req);
      if (!products.has([...products.keys()].find(id => products.get(id).sku === body.sku)) || !Number.isInteger(body.quantity) || body.quantity < 1) return error(res, 422, 'invalid_item');
      cart.items.set(body.sku, (cart.items.get(body.sku) || 0) + body.quantity);
      return send(res, 200, { cartId: cart.cartId, sku: body.sku, quantity: cart.items.get(body.sku) });
    } catch (e) { return bodyError(res, e); }
  }
  const deleteItem = path.match(/^\/carts\/([^/]+)\/items\/([^/]+)$/);
  if (method === 'DELETE' && deleteItem) {
    const user = requireUser(req, res);
    if (!user) return;
    const cart = carts.get(deleteItem[1]);
    if (!own(cart, user, res)) return;
    if (!cart.items.delete(deleteItem[2])) return error(res, 404, 'not_found');
    return send(res, 200, { removed: true });
  }

  if (method === 'POST' && path === '/orders') {
    const user = requireUser(req, res);
    if (!user) return;
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !key.trim()) return error(res, 400, 'missing_idempotency_key');
    try {
      const { body } = await jsonBody(req);
      if (!body || typeof body.cartId !== 'string') return error(res, 422, 'invalid_cart_id');
      const uniqueKey = `${user.id}:${key}`;
      const previous = idempotency.get(uniqueKey);
      if (previous) {
        if (previous.payload !== JSON.stringify(body)) return error(res, 409, 'idempotency_conflict');
        const order = orders.get(previous.orderId);
        return send(res, 201, { orderId: order.orderId, status: order.status, totalAmount: order.totalAmount });
      }
      const cart = carts.get(body.cartId);
      if (!own(cart, user, res)) return;
      if (cart.items.size === 0) return error(res, 422, 'empty_cart');
      const items = [...cart.items].map(([itemSku, quantity]) => ({ sku: itemSku, quantity }));
      if (items.some(i => (inventory.get(i.sku) || 0) < i.quantity)) return error(res, 409, 'insufficient_stock');
      const totalAmount = items.reduce((sum, i) => sum + [...products.values()].find(p => p.sku === i.sku).price * i.quantity, 0);
      for (const item of items) inventory.set(item.sku, inventory.get(item.sku) - item.quantity);
      const orderId = randomUUID();
      const order = { orderId, cartId: body.cartId, owner: user.id, items, totalAmount, currency: 'VND', status: 'PENDING_PAYMENT' };
      orders.set(orderId, order);
      idempotency.set(uniqueKey, { payload: JSON.stringify(body), orderId });
      return send(res, 201, { orderId, status: order.status, totalAmount });
    } catch (e) { return bodyError(res, e); }
  }
  const orderId = path.match(/^\/orders\/([^/]+)$/)?.[1];
  if (method === 'GET' && orderId) {
    const user = requireUser(req, res);
    if (!user) return;
    const order = orders.get(orderId);
    if (!own(order, user, res)) return;
    return send(res, 200, order);
  }
  const cancelId = path.match(/^\/orders\/([^/]+)\/cancel$/)?.[1];
  if (method === 'POST' && cancelId) {
    const user = requireUser(req, res);
    if (!user) return;
    const order = orders.get(cancelId);
    if (!own(order, user, res)) return;
    if (order.status !== 'PENDING_PAYMENT') return error(res, 409, 'invalid_order_state');
    order.status = 'CANCELLED';
    for (const item of order.items) inventory.set(item.sku, inventory.get(item.sku) + item.quantity);
    return send(res, 200, { orderId: order.orderId, status: order.status });
  }
  if (method === 'GET' && path === '/qa/orders') {
    if (!requireUser(req, res, 'admin')) return;
    const matches = [...orders.values()].filter(o => !url.searchParams.has('cartId') || o.cartId === url.searchParams.get('cartId'));
    return send(res, 200, { data: matches, total: matches.length });
  }
  if (method === 'GET' && path === '/qa/payments') {
    if (!requireUser(req, res, 'admin')) return;
    const matches = paymentLedger.filter(p => !url.searchParams.has('orderId') || p.orderId === url.searchParams.get('orderId'));
    return send(res, 200, { data: matches, total: matches.length });
  }

  if (method === 'POST' && path === '/webhooks/wallet-abc') {
    try {
      const { raw, body } = await jsonBody(req);
      const received = req.headers['x-wallet-signature'];
      const timestamp = Number(req.headers['x-wallet-timestamp']);
      if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return error(res, 401, 'invalid_timestamp');
      const expected = sign(timestamp, raw);
      if (typeof received !== 'string' || received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) return error(res, 401, 'invalid_signature');
      if (typeof body.eventId !== 'string' || typeof body.orderId !== 'string' || body.status !== 'PAID') return error(res, 422, 'invalid_event');
      if (paymentEvents.has(body.eventId)) {
        if (paymentEvents.get(body.eventId) !== raw) return error(res, 409, 'event_conflict');
        return send(res, 200, { accepted: true, duplicate: true });
      }
      const order = orders.get(body.orderId);
      if (!order) return error(res, 404, 'not_found');
      if (order.totalAmount !== body.amount || order.currency !== body.currency) return error(res, 409, 'payment_mismatch');
      if (order.status !== 'PENDING_PAYMENT') return error(res, 409, 'invalid_order_state');
      order.status = 'PAID';
      paymentEvents.set(body.eventId, raw);
      paymentLedger.push({ eventId: body.eventId, orderId: order.orderId, amount: body.amount, currency: body.currency, status: 'PAID' });
      return send(res, 200, { accepted: true, duplicate: false });
    } catch (e) { return bodyError(res, e); }
  }
  return error(res, 404, 'not_found');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  http.createServer(handleRequest).listen(port, '127.0.0.1', () => console.log(`MiniShop demo on http://127.0.0.1:${port}`));
}
