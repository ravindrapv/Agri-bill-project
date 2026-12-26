import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';

const { MONGO_URI, SHOP_PASSWORD, JWT_SECRET, SHOP_NAME, SHOP_PHONE, SHOP_ADDRESS, PORT = 5010 } = process.env;

const problems = [];
if (!MONGO_URI) problems.push('MONGO_URI is missing');
if (!SHOP_PASSWORD || SHOP_PASSWORD.length < 6) problems.push('SHOP_PASSWORD must be at least 6 characters');
if (!JWT_SECRET || JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
if (problems.length) {
  console.error(`Cannot start. Fix these in .env:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

await mongoose.connect(MONGO_URI);
// The unique indexes stop duplicate farmers, products and bills, so have them ready first.
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

createApp({
  password: SHOP_PASSWORD,
  jwtSecret: JWT_SECRET,
  shop: { name: SHOP_NAME || 'Basaveshwara Trading Company', phone: SHOP_PHONE || '', address: SHOP_ADDRESS || '' },
}).listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
