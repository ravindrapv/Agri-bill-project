import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Bill, Farmer, Interest, Lock, LoginFailure, Payment, Product, nextBillNumber } from './models.js';
import { billTotal, lineTotal, formatDate, normaliseMobile, roundMoney, rupees, today } from '../shared/format.js';
import { interestFor } from '../shared/interest.js';

const PAGE = 25;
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

/**
 * What each farmer owes and when they last bought. Always added up from the saved bills, interest and
 * payments, so the balance cannot drift from the history. Give a farmer's id to look at only that one.
 */
async function accounts(farmerId) {
  const match = farmerId ? [{ $match: { farmerId } }] : [];
  const sumOf = (Model, value) => Model.aggregate([...match, { $group: { _id: '$farmerId', sum: { $sum: value }, last: { $max: '$date' } } }]);
  const [billed, interest, paid] = await Promise.all([
    sumOf(Bill, { $subtract: ['$total', '$paidNow'] }), sumOf(Interest, '$amount'), sumOf(Payment, '$amount'),
  ]);
  const byId = new Map(billed.map((b) => [String(b._id), { due: b.sum, lastBill: b.last }]));
  const add = (rows, sign) => rows.forEach(({ _id, sum }) => {
    const account = byId.get(String(_id)) ?? { due: 0, lastBill: null };
    account.due += sign * sum;
    byId.set(String(_id), account);
  });
  add(interest, 1);
  add(paid, -1);
  return (id) => {
    const { due, lastBill } = byId.get(String(id)) ?? { due: 0, lastBill: null };
    return { due: roundMoney(due), lastBill };
  };
}

const dueNow = async (farmerId) => (await accounts(farmerId))(farmerId).due;
const farmerView = (f, account) => ({ _id: f._id, name: f.name, mobile: f.mobile, address: f.address, acres: f.acres ?? null, ...account });

// The same shape for bills, interest and payments, so screens can list them together.
const entryFields = {
  Bill: { type: { $literal: 'bill' }, date: 1, createdAt: 1, farmerId: 1, number: 1, paperNo: 1, items: 1, total: 1, paid: '$paidNow' },
  Interest: { type: { $literal: 'interest' }, date: 1, createdAt: 1, farmerId: 1, billId: 1, productId: 1, label: 1, from: 1, principal: 1, rate: 1, compound: 1, total: '$amount', paid: { $literal: 0 } },
  Payment: { type: { $literal: 'payment' }, date: 1, createdAt: 1, farmerId: 1, total: { $literal: 0 }, paid: '$amount' },
};

function entries(match, page = []) {
  const from = (Model) => [{ $match: match }, { $project: entryFields[Model.modelName] }];
  const join = (Model) => ({ $unionWith: { coll: Model.collection.name, pipeline: from(Model) } });
  return Bill.aggregate([...from(Bill), join(Interest), join(Payment), { $sort: { date: -1, createdAt: -1, _id: -1 } }, ...page]);
}

function periodFrom(query) {
  return { date: { $gte: query.from ? dayFrom(query.from) : '0000-01-01', $lte: query.to ? dayFrom(query.to) : today() } };
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// A balance check and the save that follows must not overlap for one farmer. The lock is in the
// database because on Vercel two requests can be handled by two separate copies of this server.
async function oneAtATime(key, work) {
  const owner = crypto.randomUUID();
  for (let tries = 0; ; tries += 1) {
    try {
      await Lock.updateOne({ _id: key, until: { $lt: new Date() } }, { $set: { owner, until: new Date(Date.now() + 15_000) } }, { upsert: true });
      break;
    } catch (error) {
      if (error.code !== 11000) throw error; // 11000: someone else holds it
      if (tries >= 60) throw new UserError(409, 'Another entry for this farmer is being saved. Try again.');
      await sleep(50 + Math.random() * 50);
    }
  }
  try {
    return await work();
  } finally {
    await Lock.deleteOne({ _id: key, owner });
  }
}

const LOGIN_TRIES = 10;
const LOGIN_WAIT = 15 * 60_000;

export function createApp({ password, jwtSecret, shop }) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(compression());
  app.use(express.json());

  const api = express.Router();
  // Balances must always be fresh, and customer details should not stay in a shared browser's cache.
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  api.post('/login', async (req, res) => {
    const failures = await LoginFailure.findOne({ _id: req.ip, until: { $gt: new Date() } }).lean();
    if (failures?.count >= LOGIN_TRIES) throw new UserError(429, 'Too many wrong passwords. Wait 15 minutes and try again.');
    if (!crypto.timingSafeEqual(sha(req.body?.password ?? ''), sha(password))) {
      await LoginFailure.deleteOne({ _id: req.ip, until: { $lte: new Date() } });
      await LoginFailure.updateOne({ _id: req.ip }, { $inc: { count: 1 }, $set: { until: new Date(Date.now() + LOGIN_WAIT) } }, { upsert: true });
      throw new UserError(401, 'Wrong password.');
    }
    await LoginFailure.deleteOne({ _id: req.ip });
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
    const [farmers, accountOf] = await Promise.all([Farmer.find().sort({ name: 1 }).collation({ locale: 'en' }).lean(), accounts()]);
    res.json(farmers.map((f) => farmerView(f, accountOf(f._id))));
  });

  api.post('/farmers', async (req, res) => {
    res.status(201).json(farmerView(await Farmer.create(farmerFields(req.body)), { due: 0, lastBill: null }));
  });

  api.put('/farmers/:id', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    await farmer.set(farmerFields(req.body)).save();
    res.json(farmerView(farmer, (await accounts(farmer._id))(farmer._id)));
  });

  api.get('/farmers/:id', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    const history = await entries({ farmerId: farmer._id });
    let balance = 0;
    for (const entry of history.toReversed()) entry.balance = balance = roundMoney(balance + entry.total - entry.paid);
    res.json({ farmer: farmerView(farmer, { due: balance, lastBill: history.find((h) => h.type === 'bill')?.date ?? null }), history });
  });

  api.delete('/farmers/:id', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    await oneAtATime(String(farmer._id), async () => {
      const used = await Promise.all([Bill, Interest, Payment].map((Model) => Model.exists({ farmerId: farmer._id })));
      if (used.some(Boolean)) throw new UserError(400, 'This farmer has bills or payments, so the record must stay.');
      await farmer.deleteOne();
    });
    res.json({ ok: true });
  });

  api.post('/farmers/:id/payments', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    const requestId = requestIdFrom(req.body);
    const paid = amount(req.body.amount, 'amount');
    if (paid <= 0) throw new UserError(400, 'Amount must be more than ₹0.');
    const date = dayFrom(req.body.date);
    await oneAtATime(String(farmer._id), async () => {
      if (await Payment.exists({ requestId })) return;
      const due = await dueNow(farmer._id);
      if (due <= 0) throw new UserError(400, 'Nothing is due. This account is clear.');
      if (paid > due) throw new UserError(400, `Only ${rupees(due)} is due. Enter that amount or less.`);
      await Payment.create({ requestId, farmerId: farmer._id, date, amount: paid });
    });
    res.status(201).json({ ok: true });
  });

  api.post('/farmers/:id/interest', async (req, res) => {
    const farmer = await findOr404(Farmer, req.params.id, 'Farmer');
    const requestId = requestIdFrom(req.body);
    const principal = amount(req.body.principal, 'amount');
    const rate = amount(req.body.rate, 'interest rate');
    const from = dayFrom(req.body.from);
    const date = dayFrom(req.body.to);
    const compound = req.body.compound !== false;
    if (rate <= 0 || rate > 20) throw new UserError(400, 'Interest must be more than 0% and not over 20% a month.');
    if (from >= date) throw new UserError(400, 'The end date must be after the start date.');

    const bill = req.body.billId ? await findOr404(Bill, req.body.billId, 'Bill') : null;
    if (bill && !bill.farmerId.equals(farmer._id)) throw new UserError(400, 'That bill belongs to another farmer.');
    const item = bill && req.body.productId ? bill.items.find((i) => String(i.productId) === req.body.productId) : null;
    if (bill && from < bill.date) throw new UserError(400, `Interest on this bill cannot start before ${formatDate(bill.date)}, the day of the bill.`);
    if (bill && req.body.productId && !item) throw new UserError(400, 'That product is not on this bill.');
    const target = { farmerId: farmer._id, billId: bill?._id ?? null, productId: item?.productId ?? null };

    const total = interestFor({ principal, rate, from, to: date, compound });
    if (total <= 0) throw new UserError(400, 'The interest comes to ₹0. Check the amount and dates.');
    await oneAtATime(String(farmer._id), async () => {
      if (await Interest.exists({ requestId })) return;
      const due = await dueNow(farmer._id);
      if (principal > due) throw new UserError(400, `Only ${rupees(due)} is due. Interest cannot be on more than that.`);
      const overlap = await Interest.findOne({ ...target, from: { $lt: date }, date: { $gt: from } }).sort({ date: -1 });
      if (overlap) throw new UserError(409, `Interest on this is already added from ${formatDate(overlap.from)} to ${formatDate(overlap.date)}. Choose dates outside that.`);
      const label = item ? `${item.name}, Bill No. ${bill.number}` : bill ? `Bill No. ${bill.number}` : 'Whole balance';
      await Interest.create({ requestId, ...target, label, date, from, principal, rate, compound, amount: total });
    });
    res.status(201).json({ ok: true });
  });

  api.delete('/interest/:id', async (req, res) => {
    const interest = await findOr404(Interest, req.params.id, 'Interest');
    await oneAtATime(String(interest.farmerId), async () => {
      if (roundMoney((await dueNow(interest.farmerId)) - interest.amount) < 0) {
        throw new UserError(400, 'This interest is already paid. Remove the payment first.');
      }
      await interest.deleteOne();
    });
    res.json({ ok: true });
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
    const paperNo = text(req.body.paperNo);

    const bill = await oneAtATime(String(farmer._id), async () => {
      const existing = await Bill.findOne({ requestId });
      if (existing) return existing;
      const typedTwice = paperNo && await Bill.findOne({ farmerId: farmer._id, paperNo, date });
      if (typedTwice) throw new UserError(409, `Paper bill ${paperNo} of ${formatDate(date)} is already entered for ${farmer.name}, as Bill No. ${typedTwice.number}.`);
      return Bill.create({
        requestId,
        number: await nextBillNumber(),
        date,
        paperNo,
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
    const [due, interest] = await Promise.all([dueNow(bill.farmerId), Interest.find({ billId: bill._id }).sort({ date: 1 }).lean()]);
    res.json({ ...bill.toObject(), dueNow: due, interest });
  });

  api.delete('/bills/:id', async (req, res) => {
    const bill = await findOr404(Bill, req.params.id, 'Bill');
    await oneAtATime(String(bill.farmerId), async () => {
      if (await Interest.exists({ billId: bill._id })) throw new UserError(400, 'Interest was added on this bill. Remove that interest first.');
      const due = await dueNow(bill.farmerId);
      if (roundMoney(due - bill.total + bill.paidNow) < 0) {
        throw new UserError(400, 'Payments were already received against this bill. Remove those payments first.');
      }
      await bill.deleteOne();
    });
    res.json({ ok: true });
  });

  // Everything the shop sold and collected between two days. The dues are always as of now.
  // The database does the adding up, so this stays quick with many thousands of bills.
  api.get('/dashboard', async (req, res) => {
    const inPeriod = { $match: periodFrom(req.query) };
    const month = { $substrBytes: ['$date', 0, 7] };
    const group = (Model, fields) => Model.aggregate([inPeriod, { $facet: {
      months: [{ $group: { _id: month, ...fields } }],
      farmers: [{ $group: { _id: '$farmerId', ...fields } }],
    } }]).then(([result]) => result);

    const [farmers, accountOf, bills, interest, payments, products] = await Promise.all([
      Farmer.find().lean(),
      accounts(),
      group(Bill, { sold: { $sum: '$total' }, collected: { $sum: '$paidNow' }, bills: { $sum: 1 } }),
      group(Interest, { interest: { $sum: '$amount' } }),
      group(Payment, { collected: { $sum: '$amount' } }),
      Bill.aggregate([
        inPeriod, { $unwind: '$items' },
        { $group: { _id: { name: { $toLower: '$items.name' }, unit: '$items.unit' }, name: { $first: '$items.name' }, quantity: { $sum: '$items.quantity' }, total: { $sum: '$items.total' } } },
        { $sort: { total: -1 } },
      ]),
    ]);

    const merge = (part) => {
      const rows = new Map();
      for (const row of [...bills[part], ...interest[part], ...payments[part]]) {
        const sum = rows.get(String(row._id)) ?? { sold: 0, collected: 0, interest: 0, bills: 0 };
        for (const key of Object.keys(sum)) sum[key] = roundMoney(sum[key] + (row[key] ?? 0));
        rows.set(String(row._id), sum);
      }
      return rows;
    };
    const months = [...merge('months')].map(([key, sums]) => ({ month: key, ...sums })).sort((a, b) => b.month.localeCompare(a.month));
    const byFarmer = merge('farmers');
    const people = farmers.map((f) => {
      const { sold = 0, collected = 0 } = byFarmer.get(String(f._id)) ?? {};
      return { ...farmerView(f, accountOf(f._id)), bought: sold, paid: collected };
    });
    const total = (rows, key) => roundMoney(rows.reduce((sum, row) => sum + row[key], 0));

    res.json({
      totals: { sold: total(months, 'sold'), collected: total(months, 'collected'), interest: total(months, 'interest'), bills: total(months, 'bills'), due: total(people, 'due') },
      farmers: people.filter((f) => f.due > 0 || f.bought > 0 || f.paid > 0).sort((a, b) => b.due - a.due || b.bought - a.bought),
      products: products.map((p) => ({ key: `${p._id.name}|${p._id.unit}`, name: p.name, unit: p._id.unit, quantity: roundMoney(p.quantity), total: roundMoney(p.total) })),
      months,
    });
  });

  api.get('/entries', async (req, res) => {
    const skip = Math.max(0, Number.parseInt(req.query.skip, 10) || 0);
    const rows = await entries(periodFrom(req.query), [{ $skip: skip }, { $limit: PAGE + 1 }]);
    const farmers = await Farmer.find({ _id: { $in: rows.map((e) => e.farmerId) } }).select('name').lean();
    const names = new Map(farmers.map((f) => [String(f._id), f.name]));
    res.json({ entries: rows.slice(0, PAGE).map((e) => ({ ...e, farmerName: names.get(String(e.farmerId)) })), more: rows.length > PAGE });
  });

  api.use((req, res) => res.status(404).json({ message: 'Not found.' }));

  app.use('/api', api);
  // Built files have a new name whenever they change, so browsers can keep them for a year.
  // index.html names the current ones, so it is checked on every visit.
  app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  const page = { headers: { 'Cache-Control': 'no-cache' } };
  app.use(express.static(DIST, { index: false, cacheControl: false }));
  app.get('/{*page}', (req, res) => res.sendFile(path.join(DIST, 'index.html'), { ...page, cacheControl: false }));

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
