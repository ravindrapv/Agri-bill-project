import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const money = { type: Number, required: true, min: 0 };

export const Farmer = model('Farmer', new Schema({
  name: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, unique: true },
  address: { type: String, required: true, trim: true },
  acres: { type: Number, min: 0, default: null },
}, { timestamps: true }));

export const Product = model('Product', new Schema({
  name: { type: String, required: true, trim: true },
  nameKey: { type: String, required: true, unique: true }, // lower-case name, stops duplicates
  unit: { type: String, trim: true, default: '' },
  price: money,
}, { timestamps: true }));

// The day written on the paper bill, as YYYY-MM-DD. createdAt is when it was typed in, often later.
const day = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };

// A bill keeps its own copy of the farmer, product names and prices,
// so an old bill never changes when a price or address is edited later.
const billSchema = new Schema({
  number: { type: Number, required: true, unique: true },
  date: day,
  paperNo: { type: String, trim: true, default: '' },
  requestId: { type: String, required: true, unique: true }, // stops a double tap making two bills
  farmerId: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true },
  farmer: { name: String, mobile: String, address: String },
  items: [{
    _id: false,
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    name: String,
    unit: String,
    price: money,
    quantity: money,
    total: money,
  }],
  total: money,
  paidNow: money,
}, { timestamps: true });

const paymentSchema = new Schema({
  requestId: { type: String, required: true, unique: true },
  farmerId: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true },
  date: day,
  amount: money,
}, { timestamps: true });

// Interest the shop chose to add, with how it was worked out.
const interestSchema = new Schema({
  requestId: { type: String, required: true, unique: true },
  farmerId: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true },
  billId: { type: Schema.Types.ObjectId, ref: 'Bill', default: null, index: true }, // null: on the whole balance
  productId: { type: Schema.Types.ObjectId, default: null }, // set when it is for one product on that bill
  label: String,
  date: day, // the day the interest runs up to
  from: day,
  principal: money,
  rate: money, // percent a month
  compound: { type: Boolean, required: true },
  amount: money,
}, { timestamps: true });

for (const schema of [billSchema, paymentSchema, interestSchema]) {
  schema.index({ farmerId: 1, date: 1 });
  schema.index({ date: -1, createdAt: -1 });
}

export const Bill = model('Bill', billSchema);
export const Payment = model('Payment', paymentSchema);
export const Interest = model('Interest', interestSchema);

// Both are deleted by the database once "until" has passed.
const untilDate = { type: Date, required: true, expires: 0 };
export const Lock = model('Lock', new Schema({ _id: String, owner: String, until: untilDate }));
export const LoginFailure = model('LoginFailure', new Schema({ _id: String, count: { type: Number, default: 0 }, until: untilDate }));

const Counter = model('Counter', new Schema({ _id: String, value: Number }));

export async function nextBillNumber() {
  const counter = await Counter.findByIdAndUpdate('bill', { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
  return counter.value;
}
