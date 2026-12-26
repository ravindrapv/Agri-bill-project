import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const money = { type: Number, required: true, min: 0 };

export const Farmer = model('Farmer', new Schema({
  name: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, unique: true },
  address: { type: String, required: true, trim: true },
}, { timestamps: true }));

export const Product = model('Product', new Schema({
  name: { type: String, required: true, trim: true },
  nameKey: { type: String, required: true, unique: true }, // lower-case name, stops duplicates
  unit: { type: String, trim: true, default: '' },
  price: money,
}, { timestamps: true }));

// A bill keeps its own copy of the farmer, product names and prices,
// so an old bill never changes when a price or address is edited later.
export const Bill = model('Bill', new Schema({
  number: { type: Number, required: true, unique: true },
  requestId: { type: String, required: true, unique: true }, // stops a double tap making two bills
  farmerId: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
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
  previousDue: money,
  dueAfter: money,
}, { timestamps: true }));

export const Payment = model('Payment', new Schema({
  requestId: { type: String, required: true, unique: true },
  farmerId: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  amount: money,
}, { timestamps: true }));

const Counter = model('Counter', new Schema({ _id: String, value: Number }));

export async function nextBillNumber() {
  const counter = await Counter.findByIdAndUpdate('bill', { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
  return counter.value;
}
