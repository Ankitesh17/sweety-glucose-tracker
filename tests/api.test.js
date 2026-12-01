import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
import { createPool, migrate } from '../server/db.js';

describe('HTTP API with PostgreSQL', { skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL' }, () => {
  const today = '2026-10-15';
  const emails = [];
  const password = 'ExamplePassword123';
  let pool;
  let server;
  let base;

  before(async () => {
    pool = createPool(process.env.TEST_DATABASE_URL);
    await migrate(pool);
    server = createApp(pool, { now: () => new Date(today + 'T10:00:00Z') }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  });

  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    if (pool) {
      try {
        if (emails.length) await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
      } finally {
        await pool.end();
      }
    }
  });

  async function request(path, { method = 'GET', body, cookie } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      cookie: response.headers.get('set-cookie'),
      data: response.status === 204 ? undefined : await response.json(),
    };
  }

  async function account() {
    const email = randomUUID() + '@sweety.example';
    emails.push(email);
    const registration = await request('/register', { method: 'POST', body: { name: 'Test Patient', email, password } });
    assert.equal(registration.status, 201);
    const login = await request('/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    assert.match(login.cookie, /HttpOnly/);
    assert.match(login.cookie, /SameSite=Strict/);
    return { email, cookie: login.cookie.split(';')[0] };
  }

  test('hashes passwords and invalidates the session on logout', async () => {
    const { email, cookie } = await account();
    const { rows: [stored] } = await pool.query('SELECT password_hash FROM users WHERE email = $1', [email]);
    assert.notEqual(stored.password_hash, password);
    assert.equal(await bcrypt.compare(password, stored.password_hash), true);
    assert.equal((await request('/login', { method: 'POST', body: { email, password: 'wrong' } })).status, 401);
    assert.equal((await request('/me', { cookie })).data.user.email, email);
    assert.equal((await request('/logout', { method: 'POST', cookie })).status, 204);
    assert.equal((await request('/me', { cookie })).status, 401);
  });

  test('enforces ownership on list, edit, delete and report endpoints', async () => {
    const owner = await account();
    const other = await account();
    const body = { date: today, slot: 0, value: 101 };
    const created = await request('/readings', { method: 'POST', cookie: owner.cookie, body });
    assert.equal(created.status, 201);
    const path = '/readings/' + created.data.id;
    assert.equal((await request(path, { method: 'PUT', cookie: other.cookie, body })).status, 404);
    assert.equal((await request(path, { method: 'DELETE', cookie: other.cookie })).status, 404);
    assert.deepEqual((await request('/readings', { cookie: other.cookie })).data, []);
    assert.equal((await request('/reports', { cookie: other.cookie })).data.daily.count, 0);
    assert.equal((await request(path, { method: 'PUT', cookie: owner.cookie, body: { ...body, value: 125 } })).data.value, 125);
    assert.equal((await request(path, { method: 'DELETE', cookie: owner.cookie })).status, 204);
    assert.equal((await request('/reports', { cookie: owner.cookie })).data.daily.count, 0);
  });

  test('rejects invalid readings and prevents duplicates under concurrent requests', async () => {
    const { cookie } = await account();
    const save = (slot, value, date = today) => request('/readings', { method: 'POST', cookie, body: { date, slot, value } });
    assert.match((await save(0, undefined)).data.error, /enter a glucose value/);
    assert.match((await save(0, 601)).data.error, /whole number/);
    assert.match((await save(0, 90, '2026-10-16')).data.error, /future/);
    const twin = await Promise.all([save(2, 90), save(2, 91)]);
    assert.deepEqual(twin.map(result => result.status).sort(), [201, 409]);
    assert.match(twin.find(result => result.status === 409).data.error, /After lunch/);
    for (const slot of [0, 1, 3]) assert.equal((await save(slot, 100)).status, 201);
    assert.match((await save(0, 110)).data.error, /only 4 readings/);
    assert.equal((await request('/readings', { cookie })).data.length, 4);
  });

  test('reports exact inclusive dates, rounding, and daily slot order', async () => {
    const { cookie } = await account();
    const samples = [
      ['2026-08-31', 0, 200], ['2026-09-01', 0, 90], ['2026-09-30', 1, 160],
      ['2026-10-01', 0, 100], [today, 2, 116], [today, 0, 110], [today, 1, 114],
    ];
    for (const [date, slot, value] of samples) {
      assert.equal((await request('/readings', { method: 'POST', cookie, body: { date, slot, value } })).status, 201);
    }
    const { data: report } = await request('/reports?date=' + today, { cookie });
    assert.deepEqual(report.daily.readings.map(row => row.slot), [0, 1, 2]);
    assert.equal(report.daily.average, 113.3);
    assert.deepEqual(report.monthToDate, {
      from: '2026-10-01', to: today, count: 4, highest: 116, lowest: 100, average: 110,
    });
    assert.deepEqual(report.monthly, {
      from: '2026-09-01', to: '2026-09-30', count: 2, highest: 160, lowest: 90, average: 125,
    });
    const earlier = await request('/reports?date=2026-10-01', { cookie });
    assert.equal(earlier.data.monthToDate.count, 1);
  });
});
