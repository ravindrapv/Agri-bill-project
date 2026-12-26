import mongoose from 'mongoose';
import { createApp } from './app.js';

/** Reads the settings, connects to the database and returns the app ready to use. */
export async function start(env = process.env) {
  const { SHOP_PASSWORD, JWT_SECRET, SHOP_NAME, SHOP_PHONE, SHOP_ADDRESS } = env;
  const uri = env.MONGO_URI || env.MONGODB_URI; // Vercel's MongoDB Atlas integration sets MONGODB_URI

  const problems = [];
  if (!uri) problems.push('MONGO_URI is missing');
  if (!SHOP_PASSWORD || SHOP_PASSWORD.length < 8) problems.push('SHOP_PASSWORD must be at least 8 characters');
  if (!JWT_SECRET || JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (problems.length) throw new Error(`Cannot start. Fix these settings:\n- ${problems.join('\n- ')}`);

  await mongoose.connect(uri, { dbName: env.MONGO_DB || 'agribill_simple', serverSelectionTimeoutMS: 8000, maxPoolSize: 10 });
  // The unique indexes stop duplicate farmers, products and bills, so have them ready first.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

  return createApp({
    password: SHOP_PASSWORD,
    jwtSecret: JWT_SECRET,
    shop: { name: SHOP_NAME || 'Basaveshwara Trading Company', phone: SHOP_PHONE || '', address: SHOP_ADDRESS || '' },
  });
}
