import bcrypt from 'bcryptjs';
import { createPool } from './db.js';
import { dateInZone, reportRanges } from '../shared/readings.js';

const pool = createPool();
const email = 'demo@sweety.example';
const password = 'SweetyDemo123!';
const today = dateInZone(process.env.APP_TIME_ZONE ?? 'Asia/Kolkata');
const ranges = reportRanges(today);
try {
  const { rows: [user] } = await pool.query(
    'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id',
    ['Alex Morgan', email, await bcrypt.hash(password, 12)],
  );
  const id = user?.id ?? (await pool.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
  const samples = [
    [today, 0, 96], [today, 1, 134], [today, 2, 121],
    [ranges.monthToDate.from, 3, 115], [ranges.monthly.from, 0, 101],
    [ranges.monthly.to, 1, 147], [ranges.monthly.to, 2, 128],
  ];
  for (const [date, slot, value] of samples) {
    await pool.query(
      'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, reading_date, slot) DO NOTHING',
      [id, date, slot, value],
    );
  }
  console.log('Demo login: ' + email + ' / ' + password);
} finally {
  await pool.end();
}
