// Vercel runs this for every /api request. Vercel itself serves the screens from dist/ (see vercel.json).
import { start } from '../server/config.js';

let ready;

export default async function handler(req, res) {
  try {
    ready ??= start();
    const app = await ready;
    return app(req, res);
  } catch (error) {
    ready = undefined; // try again on the next request instead of staying broken
    console.error(error.message);
    res.status(503).json({ message: 'The app cannot reach its database or is not set up fully. Check the Vercel logs.' });
  }
}
