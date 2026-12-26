import 'dotenv/config';
import { start } from './config.js';

const { PORT = 5010 } = process.env;

try {
  (await start()).listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
