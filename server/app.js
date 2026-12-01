import express from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { dateError, dateInZone, readingError, reportRanges, slots } from '../shared/readings.js';

const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const digest = token => createHash('sha256').update(token).digest('hex');
const readingColumns = 'id, reading_date::text AS date, slot, value';

export function createApp(pool, {
  timeZone = 'Asia/Kolkata', secure = false, now = () => new Date(), staticDir,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  const api = express.Router();
  app.use('/api', api);

  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure, path: '/api' };
  const tokenFrom = req => req.headers.cookie?.match(/(?:^|;\s*)sweety_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const today = () => dateInZone(timeZone, now());

  api.post('/register', async (req, res) => {
    const { name, email, password } = req.body ?? {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
      return res.status(400).json({ error: 'Enter a name with 1 to 80 characters.' });
    }
    if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Use a password of at least 8 characters and at most 72 bytes.' });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING',
      [name.trim(), normalizedEmail, passwordHash],
    );
    if (!result.rowCount) return res.status(409).json({ error: 'This email is already registered.' });
    res.status(201).json({ message: 'Account created. Log in to get started.' });
  });

  const dummyHash = bcrypt.hashSync(randomBytes(24).toString('hex'), 12);
  api.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Enter your email and password.' });
    }
    const { rows: [user] } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1', [email.trim().toLowerCase()],
    );
    const matches = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
    if (!user || !matches) return res.status(401).json({ error: 'Email or password is incorrect.' });
    const token = randomBytes(32).toString('hex');
    await pool.query('INSERT INTO sessions VALUES ($1, $2, $3)',
      [digest(token), user.id, new Date(now().getTime() + sessionDuration)]);
    res.cookie('sweety_session', token, { ...cookieOptions, maxAge: sessionDuration });
    res.json({ user: { id: user.id, name: user.name, email: user.email }, today: today() });
  });

  api.use(async (req, res, next) => {
    const token = tokenFrom(req);
    if (!token) return res.status(401).json({ error: 'Log in to continue.' });
    req.sessionHash = digest(token);
    const { rows: [user] } = await pool.query(
      'SELECT users.id, name, email FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = $1 AND expires_at > $2',
      [req.sessionHash, now()],
    );
    if (!user) return res.status(401).json({ error: 'Log in to continue.' });
    req.user = user;
    next();
  });

  api.get('/me', (req, res) => res.json({ user: req.user, today: today() }));
  api.post('/logout', async (req, res) => {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [req.sessionHash]);
    res.clearCookie('sweety_session', cookieOptions).sendStatus(204);
  });

  api.get('/readings', async (req, res) => {
    const date = req.query.date ?? today();
    const error = dateError(date, today());
    if (error) return res.status(400).json({ error });
    const { rows } = await pool.query(
      'SELECT ' + readingColumns + ' FROM readings WHERE user_id = $1 AND reading_date = $2 ORDER BY slot',
      [req.user.id, date],
    );
    res.json(rows);
  });

  api.param('id', (req, res, next, id) => {
    if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > 2147483647) {
      return res.status(404).json({ error: 'Reading not found.' });
    }
    next();
  });

  async function saveReading(req, res) {
    const { date, slot, value } = req.body ?? {};
    const error = readingError({ date, slot, value }, today());
    if (error) return res.status(400).json({ error });
    const id = req.params.id;
    try {
      const values = [req.user.id, date, slot, value];
      const statement = id
        ? 'UPDATE readings SET reading_date = $2, slot = $3, value = $4 WHERE user_id = $1 AND id = $5'
        : 'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)';
      if (id) values.push(id);
      const { rows: [reading] } = await pool.query(statement + ' RETURNING ' + readingColumns, values);
      if (!reading) return res.status(404).json({ error: 'Reading not found.' });
      res.status(id ? 200 : 201).json(reading);
    } catch (err) {
      if (err.code !== '23505' || err.constraint !== 'readings_user_date_slot') throw err;
      if (!id) {
        const { rowCount } = await pool.query(
          'SELECT slot FROM readings WHERE user_id = $1 AND reading_date = $2', [req.user.id, date],
        );
        if (rowCount === slots.length) {
          return res.status(409).json({ error: 'You can add only 4 readings per day.' });
        }
      }
      res.status(409).json({ error: 'You already have an ' + slots[slot] + ' reading for this date.' });
    }
  }

  api.post('/readings', saveReading);
  api.put('/readings/:id', saveReading);
  api.delete('/readings/:id', async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM readings WHERE user_id = $1 AND id = $2',
      [req.user.id, req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Reading not found.' });
    res.sendStatus(204);
  });

  api.get('/reports', async (req, res) => {
    const date = req.query.date ?? today();
    const error = dateError(date, today());
    if (error) return res.status(400).json({ error });

    const ranges = reportRanges(date);
    const { monthly, monthToDate } = ranges;
    const { rows } = await pool.query(
      'SELECT ' + readingColumns + ' FROM readings WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3 ORDER BY reading_date, slot',
      [req.user.id, monthly.from ?? monthToDate.from, date],
    );
    const dailyReadings = rows.filter(row => row.date === date);
    const report = (range, readings) => {
      if (!readings.length) return { ...range, count: 0, highest: null, lowest: null, average: null };
      const values = readings.map(row => row.value);
      const average = values.reduce((sum, value) => sum + value, 0) / values.length;
      return {
        ...range, count: values.length, highest: Math.max(...values),
        lowest: Math.min(...values), average: Math.round(average * 10) / 10,
      };
    };
    res.json({
      daily: { ...report(ranges.daily, dailyReadings), readings: dailyReadings },
      monthToDate: report(monthToDate, rows.filter(row => row.date >= monthToDate.from)),
      monthly: report(monthly, rows.filter(row => row.date < monthToDate.from)),
    });
  });

  api.use((req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  if (staticDir) app.use(express.static(staticDir));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (err.status === 413) return res.status(413).json({ error: 'Request is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
