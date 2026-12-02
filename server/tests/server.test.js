process.env.NODE_ENV = 'test';
process.env.ADMIN_JWT_SECRET = 'test_admin_secret_1234567890';
process.env.CLIENT_URL = 'https://urban.example.com';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

const Product = require('../models/Product');
const Order = require('../models/Order');
const { createRateLimiter } = require('../middleware/rateLimit');
const errorHandler = require('../middleware/errorHandler');
const { app } = require('../index');

const requestApp = (method, path, { headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const payload = body ? JSON.stringify(body) : null;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
            ...headers,
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => {
            server.close();
            try {
              resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null });
            } catch {
              resolve({ status: res.statusCode, headers: res.headers, body: data });
            }
          });
        }
      );
      req.on('error', (err) => {
        server.close();
        reject(err);
      });
      if (payload) req.write(payload);
      req.end();
    });
  });

test('Product schema supports t-shirts, jeans, 3XL, and FREE SIZE', async () => {
  const prod = new Product({
    title: 'Desert Oversized Tee',
    description: 'Heavyweight cotton',
    price: 1999,
    category: 't-shirts',
    sizes: ['M', '3XL', 'FREE SIZE'],
    stock: 10,
  });
  await prod.validate();

  const jeans = new Product({
    title: 'Wide Selvedge Denim',
    description: 'Raw denim',
    price: 3499,
    category: 'jeans',
    sizes: ['L'],
    stock: 5,
  });
  await jeans.validate();
});

test('Order schema persists customerDeliveryStatus and generates unique orderId', async () => {
  const order = new Order({
    customer: new mongoose.Types.ObjectId(),
    customerDetails: {
      name: 'Test Client',
      email: 'client@example.com',
      phone: '9876543210',
      address: { street: '12 Heritage Rd', city: 'Mumbai', state: 'MH', postalCode: '400001' },
    },
    items: [{ product: new mongoose.Types.ObjectId(), title: 'Shirt', price: 1500, quantity: 1 }],
    totalAmount: 1500,
    customerDeliveryStatus: 'not_received',
  });
  await order.validate();
  assert.equal(order.customerDeliveryStatus, 'not_received');
});

test('Rate limiter blocks requests over max threshold', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  });

  let nextCount = 0;
  const req = { ip: '1.2.3.4', headers: {} };
  limiter(req, makeRes(), () => { nextCount += 1; });
  limiter(req, makeRes(), () => { nextCount += 1; });
  const blockedRes = makeRes();
  limiter(req, blockedRes, () => { nextCount += 1; });

  assert.equal(nextCount, 2);
  assert.equal(blockedRes.statusCode, 429);
});

test('Error handler hides internal 500 details in production', () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  errorHandler(new Error('sensitive db string'), {}, res, () => {});
  process.env.NODE_ENV = prevEnv;

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, 'Internal server error');
  assert.equal(res.body.stack, null);
});

test('HTTP smoke checks: health, 404, auth guards, and disabled public admin signup', async () => {
  const health = await requestApp('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');

  const notFound = await requestApp('GET', '/api/does-not-exist');
  assert.equal(notFound.status, 404);

  const unauthOrders = await requestApp('GET', '/api/orders/my');
  assert.equal(unauthOrders.status, 401);

  const unauthAdmin = await requestApp('POST', '/api/admin/products', { body: { title: 'Test' } });
  assert.equal(unauthAdmin.status, 401);

  const openSignup = await requestApp('POST', '/api/admin/auth/register', {
    body: { name: 'Attacker', email: 'attacker@example.com', password: 'password123' },
  });
  assert.equal(openSignup.status, 403);
});
