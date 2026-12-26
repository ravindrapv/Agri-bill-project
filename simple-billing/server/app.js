import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Bill, Farmer, Payment, Product, nextBillNumber } from './models.js';
import { billTotal, lineTotal, normaliseMobile, productTotals, roundMoney, rupees, today } from '../shared/format.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

class UserError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const sha = (value) => crypto.createHash('sha256').update(String(value)).digest();

function amount(value, label) {
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0) throw new UserError(400, `Enter a valid ${label}.`);
  return roundMoney(n);
}

function dayFrom(value) {
  const day = text(value);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
  if (!valid) throw new UserError(400, 'Enter a valid date.');
  if (day > today()) throw new UserError(400, 'The date cannot be after today.');
  return day;
}

function requestIdFrom(body) {
  const id = text(body.requestId);
  if (!id || id.length > 100) throw new UserError(400, 'Missing request id.');
  return id;
}

async function findOr404(Model, id, label) {
  const doc = mongoose.isValidObjectId(id) ? await Model.findById(id) : null;
  if (!doc) throw new UserError(404, `${label} not found.`);
  return doc;
}

function farmerFields(body) {
  const name = text(body.name);
  const address = text(body.address);
  const mobile = normaliseMobile(body.mobile);
  if (!name) throw new UserError(400, 'Enter the farmer’s name.');
  if (!mobile) throw new UserError(400, 'Enter a 10-digit mobile number.');
  if (!address) throw new UserError(400, 'Enter the address or village.');
  const acres = text(String(body.acres ?? '')) ? amount(body.acres, 'number of acres') : null;
  return { name, address, mobile, acres };
}

function productFields(body) {
  const name = text(body.name);
  if (!name) throw new UserError(400, 'Enter the product name.');
  const price = amount(body.price, 'price');
  if (price <= 0) throw new UserError(400, 'Price must be more than ₹0.');
  return { name, nameKey: name.toLowerCase(), unit: text(body.unit), price };
}

/** The amount owed is always added up from bills and payments, so it cannot drift from the history. */
async function duesByFarmer(farmerId) {
  const match = farmerId ? [{ $match: { farmerId } }] : [];
  const [billed, paid] = await Promise.all([
    Bill.aggregate([...match, { $group: { _id: '$farmerId', sum: { $sum: { $subtract: ['$total', '$paidNow'] } } } }]),
    Payment.aggregate([...match, { $group: { _id: '$farmerId', sum: { $sum: '$amount' } } }]),
  ]);
  const dues = new Map(billed.map((b) => [String(b._id), b.sum]));
  for (const p of paid) dues.set(String(p._id), (dues.get(String(p._id)) ?? 0) - p.sum);
  return dues;
}

const dueOf = (dues, id) => roundMoney(dues.get(String(id)) ?? 0);
const farmerView = (f, due) => ({ _id: f._id, name: f.name, mobile: f.mobile, address: f.address, acres: f.acres ?? null, due });

const byDay = (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;

// Balance checks and the save that follows must not overlap for one farmer.
const queues = new Map();
function oneAtATime(key, work) {
  const run = (queues.get(key) ?? Promise.resolve()).then(work);
  const settled = run.catch(() => {}).then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  queues.set(key, settled);
  return run;
}

export function createApp({ password, jwtSecret, shop }) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const api = express.Router();

  api.post('/login', rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, message: { message: 'Too many wrong passwords. Wait 15 minutes and try again.' } }), (req, res) => {
    if (!crypto.timingSafeEqual(sha(req.body?.password ?? ''), sha(password))) throw new UserError(401, 'Wrong password.');
    res.json({ token: jwt.sign({ shop: true }, jwtSecret, { expiresIn: '30d' }) });
  });

  api.use((req, res, next) => {
    try {
      jwt.verify((req.headers.authorization ?? '').replace(/^Bearer /, ''), jwtSecret, { algorithms: ['HS256'] });
    } catch {
      throw new UserError(401, 'Please log in again.');
    }
    req.body ??= {};
    next();
  });

  api.get('/shop', (req, res) => res.json(shop));

  api.get('/farmers', async (req, res) => {
    const [farmers, dues] = await Promise.all([Farmer.find().sort({ name: 1 }).collation({ locale: 'en' }).lean(), duesByFarmer()]);
    res.json(farmers.map((f) => farmerView(f, dueOf(dues, f._id))));
  });

  api.post('/farmers', async (req, res) => {
    res.status(201).json(farmerView(await Farmer.create(farmerFields(req.body)), 0));
  });

  api.put('/farmers/:id', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    await farmer.set(farmerFields(req.body)).save();
    res.json(farmerView(farmer, dueOf(await duesByFarmer(farmer._id), farmer._id)));
  });

  api.get('/farmers/:id', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    const [bills, payments] = await Promise.all([Bill.find({ farmerId: farmer._id }).lean(), Payment.find({ farmerId: farmer._id }).lean()]);
    let balance = 0;
    const history = [
      ...bills.map((b) => ({ type: 'bill', _id: b._id, date: b.date, createdAt: b.createdAt, number: b.number, paperNo: b.paperNo, items: b.items, total: b.total, paid: b.paidNow })),
      ...payments.map((p) => ({ type: 'payment', _id: p._id, date: p.date, createdAt: p.createdAt, total: 0, paid: p.amount })),
    ].sort(byDay);
    for (const entry of history) entry.balance = balance = roundMoney(balance + entry.total - entry.paid);
    res.json({ farmer: farmerView(farmer, balance), history: history.reverse() });
  });

  api.post('/farmers/:id/payments', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    const requestId = requestIdFrom(req.body);
    const paid = amount(req.body.amount, 'amount');
    if (paid <= 0) throw new UserError(400, 'Amount must be more than ₹0.');
    const date = dayFrom(req.body.date);
    await oneAtATime(String(farmer._id), async () => {
      if (await Payment.exists({ requestId })) return;
      const due = dueOf(await duesByFarmer(farmer._id), farmer._id);
      if (paid > due) throw new UserError(400, `Only ${rupees(due)} is due. Enter that amount or less.`);
      await Payment.create({ requestId, farmerId: farmer._id, date, amount: paid });
    });
    res.status(201).json({ ok: true });
  });

  api.delete('/payments/:id', async (req, res) => {
    await (await findOr404(Payment, req.params.id, 'Payment')).deleteOne();
    res.json({ ok: true });
  });

  api.get('/products', async (req, res) => {
    res.json(await Product.find().sort({ nameKey: 1 }).select('name unit price').lean());
  });

  api.post('/products', async (req, res) => {
    const { _id, name, unit, price } = await Product.create(productFields(req.body));
    res.status(201).json({ _id, name, unit, price });
  });

  api.put('/products/:id', async (req, res) => {
    const product = await findOr404(Product, req.params.id, 'Product');
    const { _id, name, unit, price } = await product.set(productFields(req.body)).save();
    res.json({ _id, name, unit, price });
  });

  api.delete('/products/:id', async (req, res) => {
    await (await findOr404(Product, req.params.id, 'Product')).deleteOne();
    res.json({ ok: true });
  });

  api.post('/bills', async (req, res) => {
    const farmer = await findOr404(Farmer, req.body.farmerId, 'Farmer');
    const requestId = requestIdFrom(req.body);
    const lines = Array.isArray(req.body.items) ? req.body.items : [];
    if (!lines.length) throw new UserError(400, 'Add at least one product.');

    const items = [];
    for (const line of lines) {
      const product = await findOr404(Product, line?.productId, 'Product');
      const quantity = amount(line.quantity, `quantity for ${product.name}`);
      if (quantity <= 0) throw new UserError(400, `Enter the quantity for ${product.name}.`);
      // The rate on the paper bill can differ from today's price, so each line may carry its own.
      const price = amount(line.price ?? product.price, `rate for ${product.name}`);
      if (price <= 0) throw new UserError(400, `Enter the rate for ${product.name}.`);
      items.push({ productId: product._id, name: product.name, unit: product.unit, price, quantity, total: lineTotal(price, quantity) });
    }
    const total = billTotal(items);
    const paidNow = amount(req.body.paidNow ?? 0, 'paid amount');
    if (paidNow > total) throw new UserError(400, `Paid amount is more than the bill total of ${rupees(total)}.`);

    const date = dayFrom(req.body.date);

    const bill = await oneAtATime(String(farmer._id), async () => {
      const existing = await Bill.findOne({ requestId });
      if (existing) return existing;
      return Bill.create({
        requestId,
        number: await nextBillNumber(),
        date,
        paperNo: text(req.body.paperNo),
        farmerId: farmer._id,
        farmer: { name: farmer.name, mobile: farmer.mobile, address: farmer.address },
        items,
        total,
        paidNow,
      });
    });
    res.status(201).json(bill);
  });

  api.get('/bills/:id', async (req, res) => {
    const bill = await findOr404(Bill, req.params.id, 'Bill');
    res.json({ ...bill.toObject(), dueNow: dueOf(await duesByFarmer(bill.farmerId), bill.farmerId) });
  });

  api.delete('/bills/:id', async (req, res) => {
    const bill = await findOr404(Bill, req.params.id, 'Bill');
    await oneAtATime(String(bill.farmerId), async () => {
      const due = dueOf(await duesByFarmer(bill.farmerId), bill.farmerId);
      if (roundMoney(due - bill.total + bill.paidNow) < 0) {
        throw new UserError(400, 'Payments were already received against this bill. Remove those payments first.');
      }
      await bill.deleteOne();
    });
    res.json({ ok: true });
  });

  // Everything the shop sold and collected between two days. The dues are always as of now.
  api.get('/dashboard', async (req, res) => {
    const from = req.query.from ? dayFrom(req.query.from) : '0000-01-01';
    const to = req.query.to ? dayFrom(req.query.to) : today();
    const inPeriod = { date: { $gte: from, $lte: to } };
    const [farmers, dues, bills, payments] = await Promise.all([
      Farmer.find().lean(), duesByFarmer(), Bill.find(inPeriod).lean(), Payment.find(inPeriod).lean(),
    ]);

    const people = new Map(farmers.map((f) => [String(f._id), { ...farmerView(f, dueOf(dues, f._id)), bought: 0, paid: 0 }]));
    const months = new Map();
    const totals = { sold: 0, collected: 0, bills: bills.length };
    const entries = [
      ...bills.map((b) => ({ type: 'bill', _id: b._id, date: b.date, createdAt: b.createdAt, number: b.number, items: b.items, total: b.total, paid: b.paidNow, farmerId: b.farmerId })),
      ...payments.map((p) => ({ type: 'payment', _id: p._id, date: p.date, createdAt: p.createdAt, total: 0, paid: p.amount, farmerId: p.farmerId })),
    ].sort(byDay).reverse();

    for (const e of entries) {
      const month = months.get(e.date.slice(0, 7)) ?? { month: e.date.slice(0, 7), sold: 0, collected: 0 };
      months.set(month.month, month);
      const person = people.get(String(e.farmerId));
      e.farmerName = person.name;
      totals.sold = roundMoney(totals.sold + e.total);
      totals.collected = roundMoney(totals.collected + e.paid);
      month.sold = roundMoney(month.sold + e.total);
      month.collected = roundMoney(month.collected + e.paid);
      person.bought = roundMoney(person.bought + e.total);
      person.paid = roundMoney(person.paid + e.paid);
    }

    res.json({
      totals: { ...totals, due: roundMoney([...people.values()].reduce((sum, f) => sum + f.due, 0)) },
      farmers: [...people.values()].filter((f) => f.due > 0 || f.bought > 0 || f.paid > 0).sort((a, b) => b.due - a.due || b.bought - a.bought),
      products: productTotals(bills),
      months: [...months.values()],
      entries,
    });
  });

  api.use((req, res) => res.status(404).json({ message: 'Not found.' }));

  app.use('/api', api);
  app.use(express.static(DIST));
  app.get('/{*page}', (req, res) => res.sendFile(path.join(DIST, 'index.html')));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.code === 11000) {
      const message = err.keyPattern?.mobile ? 'A farmer with this mobile number is already added.'
        : err.keyPattern?.nameKey ? 'This product is already added.' : 'Already saved.';
      return res.status(409).json({ message });
    }
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ message: status >= 500 ? 'Something went wrong on the server. Try again.' : err.message });
  });

  return app;
}
