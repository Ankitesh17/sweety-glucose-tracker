import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { dateError, readingError, slots } from '../shared/readings.js';
import { api } from './api.js';
import './styles.css';

const longDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const reports = [['daily', 'Daily'], ['monthToDate', 'Month-to-date'], ['monthly', 'Monthly']];
const slotIcons = ['☀', '◒', '◉', '☾'];

function Brand() {
  return <div className="brand"><span aria-hidden="true">✦</span> Sweety<span className="brand-period">.</span></div>;
}

function Auth({ onLogin }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (register) {
        const result = await api('/register', { method: 'POST', body });
        setNotice(result.message);
        setRegister(false);
      } else {
        onLogin(await api('/login', { method: 'POST', body }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-layout">
    <section className="auth-intro">
      <Brand />
      <div><p className="eyebrow">PERSONAL GLUCOSE JOURNAL</p>
        <h1>One reading<br />at a time.</h1>
        <p>Log blood glucose throughout your day and see your readings together, from today to last month.</p>
      </div>
      <div className="auth-illustration" aria-hidden="true"><span>✦</span><span>✧</span><span>✦</span></div>
    </section>
    <section className="auth-panel">
      <div className="auth-card">
        <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
        <p>{register ? 'Start your personal glucose log.' : 'Log in to view your glucose journal.'}</p>
        <form key={String(register)} onSubmit={submit}>
          {register && <label>Name<input name="name" autoComplete="name" maxLength="80" required /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
            minLength={register ? 8 : undefined} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          {notice && <p className="notice" role="status">{notice}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Log in'}</button>
        </form>
        <p className="auth-switch">{register ? 'Have an account?' : 'New to Sweety?'}{' '}
          <button className="text-button" disabled={busy} onClick={() => { setRegister(!register); setError(''); setNotice(''); }}>
            {register ? 'Log in' : 'Create account'}
          </button>
        </p>
      </div>
    </section>
  </main>;
}

function ReadingDialog({ today, initial, onClose, onSaved }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);

  async function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rawValue = fields.get('value').trim();
    const rawSlot = fields.get('slot');
    const body = {
      date: fields.get('date'), slot: rawSlot === '' ? null : Number(rawSlot),
      value: rawValue === '' ? '' : Number(rawValue),
    };
    const invalid = readingError(body, today);
    if (invalid) return setError(invalid);
    setError('');
    setBusy(true);
    try {
      await api(initial.id ? '/readings/' + initial.id : '/readings', {
        method: initial.id ? 'PUT' : 'POST', body,
      });
      onSaved(body.date);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="reading-title" onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <form noValidate onSubmit={save}>
      <h2 id="reading-title">{initial.id ? 'Edit reading' : 'Add reading'}</h2>
      <label>Date<input type="date" name="date" max={today} defaultValue={initial.date} required /></label>
      <label>Time slot<select name="slot" defaultValue={initial.slot ?? ''} required>
        <option value="">Select a time slot</option>
        {slots.map((slot, index) => <option key={slot} value={index}>{slot}</option>)}
      </select></label>
      <label>Glucose value (mg/dL)<input name="value" type="number" inputMode="numeric" min="40" max="600"
        step="1" placeholder="e.g. 110" defaultValue={initial.value ?? ''} required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save reading'}</button>
      </div>
    </form>
  </dialog>;
}

function DeleteDialog({ reading, onClose, onDeleted }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);

  async function remove() {
    setBusy(true);
    try {
      await api('/readings/' + reading.id, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="delete-title" onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <h2 id="delete-title">Delete reading?</h2>
    <p>{slots[reading.slot]} · {reading.value} mg/dL · {shortDate.format(new Date(reading.date))}</p>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="dialog-actions">
      <button className="secondary" autoFocus disabled={busy} onClick={onClose}>Cancel</button>
      <button className="danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete reading'}</button>
    </div>
  </dialog>;
}

function ReportCard({ title, report }) {
  const range = report.from && shortDate.formatRange(new Date(report.from), new Date(report.to));
  return <article className="report-card">
    <h3>{title}</h3>
    <p className="report-range">{range || 'Previous calendar month'}</p>
    {report.count === 0 ? <p className="empty-report">No readings in this period yet.</p> :
      <dl className="metrics">
        <div><dt>Average</dt><dd>{report.average.toFixed(1)} <small>mg/dL</small></dd></div>
        <div><dt>Highest</dt><dd>{report.highest} <small>mg/dL</small></dd></div>
        <div><dt>Lowest</dt><dd>{report.lowest} <small>mg/dL</small></dd></div>
        <div><dt>Readings</dt><dd>{report.count}</dd></div>
      </dl>}
  </article>;
}

function Dashboard({ session, onLogout }) {
  const { user, today } = session;
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const [error, setError] = useState('');
  const [dateMessage, setDateMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    api('/reports?date=' + encodeURIComponent(date))
      .then(result => { if (active) setData(result); })
      .catch(err => {
        if (!active) return;
        if (err.status === 401) onLogout();
        else setError(err.message);
      });
    return () => { active = false; };
  }, [date, revision, onLogout]);

  function chooseDate(next) {
    const invalid = dateError(next, today);
    setDateMessage(invalid || '');
    if (!invalid) {
      if (next !== date) setData(null);
      setDate(next);
      setNotice('');
    }
  }

  function saved(next) {
    setEditor(null);
    chooseDate(next);
    setNotice(editor.id ? 'Reading updated.' : 'Reading added.');
    setRevision(value => value + 1);
  }

  async function logout() {
    setLeaving(true);
    try {
      await api('/logout', { method: 'POST' });
      onLogout();
    } catch (err) {
      if (err.status === 401) onLogout();
      else {
        setError(err.message);
        setLeaving(false);
      }
    }
  }

  const readings = data?.daily.readings ?? [];
  return <>
    <header className="topbar"><div className="topbar-inner">
      <Brand />
      <div className="profile"><span className="avatar" aria-hidden="true">{Array.from(user.name)[0].toUpperCase()}</span>
        <span className="profile-name">{user.name}</span><button className="secondary" onClick={logout} disabled={leaving}>Log out</button>
      </div>
    </div></header>
    <main className="dashboard">
      <section className="hero">
        <div>
          <p className="eyebrow">YOUR GLUCOSE JOURNAL</p>
          <h1>Glucose overview</h1>
          <p>{longDate.format(new Date(date))}</p>
        </div>
        <button className="primary" onClick={() => setEditor({ date })}><span aria-hidden="true">＋ </span>Add reading</button>
      </section>
      <div className="date-bar">
        <label htmlFor="selected-date">Report date</label>
        <input type="date" id="selected-date" value={date} max={today} onChange={event => chooseDate(event.target.value)} />
        {date !== today && <button className="text-button" onClick={() => chooseDate(today)}>Back to today</button>}
      </div>
      {dateMessage && <p className="error" role="alert">{dateMessage}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}{' '}
        <button className="text-button" onClick={() => setRevision(value => value + 1)}>Retry reports</button></p>}
      {!data && !error && <p role="status">Loading your readings…</p>}
      {data && <>
        <section aria-labelledby="reports-title">
          <div className="section-head"><h2 id="reports-title">Reports</h2><span>Glucose in mg/dL</span></div>
          <div className="report-grid">{reports.map(([key, title]) => <ReportCard key={key} title={title} report={data[key]} />)}</div>
        </section>
        <section className="reading-section" aria-labelledby="readings-title">
          <div className="section-head"><h2 id="readings-title">Daily readings</h2><span>{readings.length} of 4 slots logged</span></div>
          {readings.length === 0 && <p className="empty-report">No readings for this date yet. Choose a slot to add one.</p>}
          <ul className="reading-list">
            {slots.map((label, slot) => {
              const reading = readings.find(item => item.slot === slot);
              return <li key={label} className="reading-row">
                <span className="slot-icon" aria-hidden="true">{slotIcons[slot]}</span>
                <div className="slot-info"><strong>{label}</strong>
                  <span>{reading ? <>{reading.value} <small>mg/dL</small></> : 'No reading'}</span></div>
                <div className="row-actions">
                  {reading ? <>
                    <button className="secondary" aria-label={'Edit ' + label} onClick={() => setEditor(reading)}>Edit</button>
                    <button className="text-button delete-button" aria-label={'Delete ' + label} onClick={() => setDeletion(reading)}>Delete</button>
                  </> : <button className="secondary" aria-label={'Add ' + label} onClick={() => setEditor({ date, slot })}>Add</button>}
                </div>
              </li>;
            })}
          </ul>
        </section>
      </>}
      <footer>Sweety · Blood glucose tracker</footer>
    </main>
    {editor && <ReadingDialog today={today} initial={editor} onClose={() => setEditor(null)} onSaved={saved} />}
    {deletion && <DeleteDialog reading={deletion} onClose={() => setDeletion(null)} onDeleted={() => {
      setDeletion(null);
      setNotice('Reading deleted.');
      setRevision(value => value + 1);
    }} />}
  </>;
}

function App() {
  const [session, setSession] = useState(undefined);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api('/me').then(result => { if (active) setSession(result); }).catch(err => {
      if (!active) return;
      if (err.status === 401) setSession(null);
      else setError('Could not connect to Sweety.');
    });
    return () => { active = false; };
  }, [attempt]);
  const logout = useRef(() => setSession(null)).current;
  if (session === undefined) return <main className="startup"><Brand />{error ?
    <p role="alert">{error} <button className="text-button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button></p> :
    <p role="status">Loading Sweety…</p>}</main>;
  return session ? <Dashboard session={session} onLogout={logout} /> : <Auth onLogin={setSession} />;
}

createRoot(document.getElementById('root')).render(<App />);
