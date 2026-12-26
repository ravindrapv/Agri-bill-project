import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { billMessage, normaliseMobile, today, whatsappLink } from '../shared/format.js';

// Always a throwaway database: its name is unique and it is dropped at the end.
const base = process.env.TEST_MONGO_HOST ?? 'mongodb://127.0.0.1:27017';
const shop = { name: 'Test Shop', phone: '9000000000', address: 'Belur' };
let server, url, token;

async function call(method, path, body, auth = token) {
  const res = await fetch(url + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

let seq = 0;
const newFarmer = async () => {
  seq += 1;
  return (await call('POST', '/farmers', { name: `Farmer ${seq}`, mobile: String(9100000000 + seq), address: 'Belur' })).data;
};
const newProduct = async (price) => {
  seq += 1;
  return (await call('POST', '/products', { name: `Product ${seq}`, unit: 'bag', price })).data;
};
const id = () => crypto.randomUUID();

before(async () => {
  await mongoose.connect(`${base}/agribill_test_${Date.now()}`);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = createApp({ password: 'secret1', jwtSecret: 'x'.repeat(32), shop }).listen(0);
  await new Promise((r) => server.once('listening', r));
  url = `http://127.0.0.1:${server.address().port}/api`;
  token = (await call('POST', '/login', { password: 'secret1' }, null)).data.token;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

test('nothing opens without the password', async () => {
  assert.equal((await call('POST', '/login', { password: 'nope' }, null)).status, 401);
  assert.equal((await call('GET', '/farmers', undefined, null)).status, 401);
  assert.equal((await call('GET', '/farmers', undefined, 'bad.token.here')).status, 401);
});

test('farmer needs a name, valid mobile and address, and the mobile cannot repeat', async () => {
  const ok = { name: 'Ramesh', mobile: '+91 98765 43210', address: 'Hassan' };
  for (const bad of [{ name: ' ' }, { mobile: '12345' }, { address: '' }]) {
    assert.equal((await call('POST', '/farmers', { ...ok, ...bad })).status, 400);
  }
  const saved = await call('POST', '/farmers', ok);
  assert.equal(saved.status, 201);
  assert.equal(saved.data.mobile, '9876543210');
  assert.equal((await call('POST', '/farmers', { ...ok, mobile: '09876543210' })).status, 409);
});

test('bill total comes from quantity and price, and the unpaid part becomes credit', async () => {
  const farmer = await newFarmer();
  const urea = await newProduct(266.5);
  const dap = await newProduct(1350);
  const first = await call('POST', '/bills', {
    date: today(), requestId: id(), farmerId: farmer._id, paidNow: 383,
    items: [{ productId: urea._id, quantity: 2 }, { productId: dap._id, quantity: 1 }],
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.total, 1883);
  assert.equal((await call('GET', `/bills/${first.data._id}`)).data.dueNow, 1500);

  const second = await call('POST', '/bills', { date: today(), requestId: id(), farmerId: farmer._id, items: [{ productId: urea._id, quantity: 0.5 }] });
  assert.equal((await call('GET', `/bills/${second.data._id}`)).data.dueNow, 1633.25);
  assert.equal(second.data.number, first.data.number + 1);

  assert.equal((await call('POST', `/farmers/${farmer._id}/payments`, { date: today(), requestId: id(), amount: 2000 })).status, 400);
  assert.equal((await call('POST', `/farmers/${farmer._id}/payments`, { date: today(), requestId: id(), amount: 633.25 })).status, 201);

  const profile = (await call('GET', `/farmers/${farmer._id}`)).data;
  assert.equal(profile.farmer.due, 1000);
  assert.deepEqual(profile.history.map((h) => [h.type, h.balance]), [['payment', 1000], ['bill', 1633.25], ['bill', 1500]]);
  assert.equal((await call('GET', '/farmers')).data.find((f) => f._id === farmer._id).due, 1000);
});

test('bad bills are refused', async () => {
  const farmer = await newFarmer();
  const p = await newProduct(100);
  const bill = (over) => call('POST', '/bills', { date: today(), requestId: id(), farmerId: farmer._id, items: [{ productId: p._id, quantity: 1 }], ...over });
  assert.equal((await bill({ items: [] })).status, 400);
  assert.equal((await bill({ items: [{ productId: p._id, quantity: 0 }] })).status, 400);
  assert.equal((await bill({ items: [{ productId: p._id, quantity: -2 }] })).status, 400);
  assert.equal((await bill({ paidNow: 101 })).status, 400);
  assert.equal((await bill({ date: '2026-02-30' })).status, 400);
  assert.equal((await bill({ date: '2999-01-01' })).status, 400);
  assert.equal((await bill({ items: [{ productId: p._id, quantity: 1, price: 0 }] })).status, 400);
  assert.equal((await bill({ farmerId: 'nope' })).status, 404);
  assert.equal((await call('GET', `/farmers/${farmer._id}`)).data.history.length, 0);
});

test('a double tap does not save twice', async () => {
  const farmer = await newFarmer();
  const p = await newProduct(100);
  const body = { date: today(), requestId: id(), farmerId: farmer._id, items: [{ productId: p._id, quantity: 1 }] };
  const [a, b] = await Promise.all([call('POST', '/bills', body), call('POST', '/bills', body)]);
  assert.equal(a.data._id, b.data._id);
  const pay = () => call('POST', `/farmers/${farmer._id}/payments`, { date: today(), requestId: id(), amount: 100 });
  const results = await Promise.all([pay(), pay()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal((await call('GET', `/farmers/${farmer._id}`)).data.farmer.due, 0);
});

test('an old bill keeps its price and names after edits', async () => {
  const farmer = await newFarmer();
  const p = await newProduct(100);
  const bill = (await call('POST', '/bills', { date: today(), requestId: id(), farmerId: farmer._id, items: [{ productId: p._id, quantity: 3 }] })).data;
  await call('PUT', `/products/${p._id}`, { name: 'Renamed', unit: 'kg', price: 999 });
  await call('DELETE', `/products/${p._id}`);
  const again = (await call('GET', `/bills/${bill._id}`)).data;
  assert.equal(again.items[0].name, p.name);
  assert.equal(again.total, 300);
});

test('WhatsApp link opens the farmer’s chat with the full bill typed in', () => {
  assert.equal(normaliseMobile('9123456789'), '9123456789'); // starts with 91 but is a 10-digit number
  const message = billMessage({
    number: 7, date: '2026-12-26', farmer: { name: 'Ramesh & Sons' }, total: 532, paidNow: 32, dueNow: 600,
    items: [{ name: 'Urea', unit: 'bag', quantity: 2, price: 266, total: 532 }],
  }, shop);
  assert.match(message, /1\. Urea: 2 bag x ₹266 = ₹532/);
  assert.match(message, /Total balance due on .+: ₹600/);
  const link = new URL(whatsappLink('9123456789', message));
  assert.equal(link.origin + link.pathname, 'https://wa.me/919123456789');
  assert.equal(link.searchParams.get('text'), message);
});

test('paper bills typed in late keep their own date and rate, and add up everywhere', async () => {
  const farmer = await newFarmer();
  const zinc = await newProduct(300);
  const bill = (date, quantity, price, paidNow = 0) => call('POST', '/bills', { requestId: id(), date, paperNo: 'A-12', farmerId: farmer._id, paidNow, items: [{ productId: zinc._id, quantity, price }] });
  const late = await bill('2025-03-20', 5, 280, 400);
  const early = await bill('2025-01-10', 10, 250);
  assert.equal(late.data.total, 1400);
  await call('POST', `/farmers/${farmer._id}/payments`, { requestId: id(), date: '2025-02-01', amount: 1000 });

  const profile = (await call('GET', `/farmers/${farmer._id}`)).data;
  assert.deepEqual(profile.history.map((h) => [h.date, h.balance]), [['2025-03-20', 2500], ['2025-02-01', 1500], ['2025-01-10', 2500]]);

  const dash = (await call('GET', '/dashboard?from=2025-01-01&to=2025-02-28')).data;
  assert.deepEqual([dash.totals.sold, dash.totals.collected, dash.totals.bills], [2500, 1000, 1]);
  const all = (await call('GET', '/dashboard?from=2025-01-01&to=2025-12-31')).data;
  assert.deepEqual([all.totals.sold, all.totals.collected], [3900, 1400]);
  assert.deepEqual(all.products.map((p) => [p.name, p.quantity, p.total]), [[zinc.name, 15, 3900]]);
  assert.deepEqual(all.months.map((m) => [m.month, m.sold, m.collected]), [['2025-03', 1400, 400], ['2025-02', 0, 1000], ['2025-01', 2500, 0]]);
  assert.equal(all.farmers.find((f) => f._id === farmer._id).due, 2500);

  // A wrong entry can be removed, but not when that would leave payments with nothing to pay for.
  assert.equal((await call('DELETE', `/bills/${late.data._id}`)).status, 200);
  assert.equal((await call('DELETE', `/bills/${early.data._id}`)).status, 400);
  await call('DELETE', `/payments/${profile.history[1]._id}`);
  assert.equal((await call('DELETE', `/bills/${early.data._id}`)).status, 200);
  assert.equal((await call('GET', `/farmers/${farmer._id}`)).data.farmer.due, 0);
});
