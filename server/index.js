import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createPool } from './db.js';

const pool = createPool();
const port = Number(process.env.PORT ?? 4381);
const timeZone = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
new Intl.DateTimeFormat('en', { timeZone });
await pool.query('SELECT 1');
const app = createApp(pool, {
  timeZone,
  secure: process.env.NODE_ENV === 'production',
  staticDir: fileURLToPath(new URL('../dist', import.meta.url)),
});
app.listen(port, () => console.log('Sweety server listening on http://localhost:' + port));
