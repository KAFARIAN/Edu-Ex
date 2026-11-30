import { useEffect, useState, type FormEvent } from 'react';
import './exchange.css';
import Learning from './Learning';
import { PRICES } from './api';
import MyItems from './Mine';
import { RegionOptions } from './Regions';
import ReportButton from './ReportButton';
import { defaultSyllabus, levelName, levelOptions } from './education';

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const X = `${API}/api/exchange`;
const CONDITIONS = ['Like New', 'Good', 'Acceptable'];

type Need = { band: string; multiplier: number; reason: string; confidence: string };
type Req = { id: number; mode: 'impact' | 'local'; requester: string; country: string; area: string; title: string;
  level: string; syllabus: string; remaining: number; verified: number; need: Need };
type Match = { id: number; donor: string; area: string; country: string; title: string; condition: string;
  edition_year: number; why: string; match_score: number; send_quantity: number; estimated_credits: number };
type Delivery = { id: number; requester: string; donor: string; title: string; quantity: number; credits: number;
  status: string; condition: string; mode: string };
type Stats = { books_reused: number; critical_books: number; credits_released: number; credits_pending: number;
  fulfilment_rate: number | null; usable_rate: number | null };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(X + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new Error(typeof detail === 'string' ? detail : 'Please check the form and try again.');
  }
  return res.json();
}

const bandClass = (band: string) =>
  `band ${band === 'Critical' ? 'high' : band === 'Moderate' ? 'moderate' : band === 'Low' ? 'lower' : 'insufficient-data'}`;

export type ActivityView = 'requests' | 'request' | 'list' | 'deliveries' | 'mine';
const NO_FILTERS = { text: '', country: '', level: '', category: '', mode: '' };

export default function Exchange({ countries, initialView = 'requests' }: { countries: { entity: string }[]; initialView?: ActivityView }) {
  const [view, setView] = useState<ActivityView>(initialView);
  const [requests, setRequests] = useState<Req[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [message, setMessage] = useState('');
  const [formCountry, setFormCountry] = useState('Nigeria');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [locked, setLocked] = useState(false);
  const [code, setCode] = useState('');
  useEffect(() => { call<{ locked: boolean }>('/admin').then(a => setLocked(a.locked)).catch(() => {}); }, []);

  const load = async () => {
    const [r, d, s] = await Promise.all([call<Req[]>('/requests'), call<Delivery[]>('/deliveries'), call<Stats>('/stats')]);
    setRequests(r); setDeliveries(d); setStats(s);
  };
  const run = async (action: () => Promise<void>) => {
    setMessage('');
    try { await action(); } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong.');
      window.scrollTo({ top: 0, behavior: 'smooth' }); // the message is at the top
    }
  };
  useEffect(() => { run(load); }, []);

  const visible = requests.filter(r => {
    const text = filters.text.trim().toLowerCase();
    return (!text || `${r.title} ${r.requester} ${r.area}`.toLowerCase().includes(text))
      && (!filters.country || r.country === filters.country)
      && (!filters.level || r.level === filters.level)
      && (!filters.category || (r as Req & { category: string }).category === filters.category)
      && (!filters.mode || r.mode === filters.mode);
  });
  const filter = (key: keyof typeof NO_FILTERS, label: string, options: (readonly [string, string])[]) => (
    <label>{label}
      <select value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>
        <option value="">All</option>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
  );

  const findMatches = (id: number) => run(async () => {
    setMatches(await call<Match[]>(`/requests/${id}/matches`)); setOpen(id);
  });
  const send = (requestId: number, listingId: number) => run(async () => {
    await call('/deliveries', { request_id: requestId, listing_id: listingId });
    setOpen(null); await load(); setView('deliveries');
    setMessage('Sent. Credits stay pending until the recipient confirms.');
  });

  const submit = (kind: 'requests' | 'listings') => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data: Record<string, unknown> = Object.fromEntries(new FormData(form));
    data.quantity = Number(data.quantity);
    if (kind === 'listings') data.edition_year = Number(data.edition_year);
    run(async () => {
      await call(`/${kind}`, data);
      form.reset(); await load(); setView('requests');
      setMessage(kind === 'requests' ? 'Request posted.' : 'Book listed. Open a request and find matches.');
    });
  };

  const field = (name: string, label: string, props: object = {}) => (
    <label>{label}<input name={name} required minLength={2} {...props} /></label>
  );
  const select = (name: string, label: string, options: string[]) => (
    <label>{label}<select name={name}>{options.map(o => <option key={o}>{o}</option>)}</select></label>
  );
  const shared = (
    <>
      <label>Country<select name="country" value={formCountry} onChange={e => setFormCountry(e.target.value)}>
        {countries.map(c => c.entity).sort().map(c => <option key={c}>{c}</option>)}
      </select></label>
      {field('area', 'Area or town (no home address)', { list: formCountry === 'Nigeria' ? 'ng-places' : 'region-places', placeholder: formCountry === 'Nigeria' ? 'e.g. Ikeja, Lagos' : 'Town, Region (pick a region if listed)' })}
      {formCountry !== 'Nigeria' && <RegionOptions country={formCountry} />}
      <label>Price band when new<select name="price" defaultValue="Medium">{PRICES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {select('category', 'Type', ['Books', 'Past questions', 'Materials'])}
      {field('title', 'Item or subject')}
      <label>Class level<select name="level" defaultValue="G7">
        {levelOptions(formCountry).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select></label>
      {field('syllabus', 'Syllabus', { key: formCountry, defaultValue: defaultSyllabus(formCountry) })}
      {field('quantity', 'Quantity', { type: 'number', min: 1, max: 500, defaultValue: 1, minLength: undefined })}
    </>
  );

  return (
    <section className="exchange">
      <div className="detail-grid ex-stats">
        <div><span>Items reused</span><b>{stats?.books_reused ?? '—'}</b></div>
        <div><span>Sent to Critical-need areas</span><b>{stats?.critical_books ?? '—'}</b></div>
        <div><span>Credits released</span><b>{stats?.credits_released ?? '—'}</b></div>
        <div><span>Credits pending</span><b>{stats?.credits_pending ?? '—'}</b></div>
        <div><span>Fulfilment rate</span><b>{stats?.fulfilment_rate != null ? `${stats.fulfilment_rate}%` : '—'}</b></div>
        <div><span>Usable delivery rate</span><b>{stats?.usable_rate != null ? `${stats.usable_rate}%` : '—'}</b></div>
      </div>
      <div className="ex-tabs">
        {([['requests', 'Requests'], ['request', 'Post a request'], ['list', 'List an item'], ['deliveries', 'Deliveries'], ['mine', 'My items']] as const)
          .map(([key, label]) => (
            <button key={key} className={view === key ? 'primary' : 'refresh'} onClick={() => { setView(key); setMessage(''); }}>
              {label}
            </button>
          ))}
      </div>
      <p className="subtext">Demo with sample data. One credit rule for every country, based on the recipient's need. Credits have no cash value.</p>
      {message && <p className="ex-message" role="status">{message}</p>}

      {view === 'requests' && (
        <>
          <div className="panel ex-form">
            <label>Search subject, school or area
              <input value={filters.text} onChange={e => setFilters({ ...filters, text: e.target.value })} placeholder="e.g. physics" />
            </label>
            {filter('country', 'Filter by country', [...new Set(requests.map(r => r.country))].sort().map(c => [c, c] as const))}
            {filter('level', 'Filter by class', [...levelOptions(filters.country)])}
            {filter('category', 'Filter by type', ['Books', 'Past questions', 'Materials'].map(c => [c, c] as const))}
            {filter('mode', 'Filter by mode', [['impact', 'School donation'], ['local', 'Local swap']])}
            <button type="button" className="refresh" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>
          </div>
          <p className="subtext" role="status">Showing {visible.length} of {requests.length} requests.</p>
          {locked && requests.some(r => !r.verified) && (
            <div className="panel ex-form">
              <label>Admin code (needed to verify schools)
                <input type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} />
              </label>
            </div>
          )}
        </>
      )}

      {view === 'requests' && visible.map(r => (
        <div className="panel ex-card" key={r.id}>
          <div className="ex-row">
            <b>{r.remaining} × {r.title} ({levelName(r.country, r.level)}, {r.syllabus})</b>
            {r.mode === 'impact'
              ? <span className={bandClass(r.need.band)}>{r.need.band} · {r.need.multiplier}x credits</span>
              : <span className="band">Local swap · no need bonus</span>}
          </div>
          <p>{r.requester} · {r.area}, {r.country}</p>
          {r.mode === 'impact' && <p>{r.need.reason} Data confidence: {r.need.confidence}.</p>}
          {r.verified
            ? <button className="refresh" onClick={() => findMatches(r.id)}>Find matches</button>
            : <button className="refresh" onClick={() => run(async () => { await call(`/requests/${r.id}/verify`, { code }); await load(); })}>
                {locked ? 'Awaiting verification — verify (admin)' : 'Awaiting verification — verify (demo admin)'}
              </button>}
          {open === r.id && (matches.length === 0
            ? <p>No matching books yet. Level and syllabus must match; local requests also need the same area.</p>
            : matches.map(m => (
              <div className="ex-row ex-match" key={m.id}>
                <p><b>{m.title}</b> · {m.condition}, {m.edition_year} edition · {m.donor}, {m.area}
                  <br />Why this match: {m.why}.</p>
                <button className="primary" onClick={() => send(r.id, m.id)}>
                  Send {m.send_quantity} for {m.estimated_credits} credits
                </button>
              </div>
            )))}
          {r.mode === 'local' && <p>Meet only at a public point such as a school or library. Under-18s need a guardian.</p>}
        </div>
      ))}

      {view === 'request' && (
        <form className="panel ex-form" onSubmit={submit('requests')}>
          <label>Mode<select name="mode">
            <option value="impact">Impact (school donation)</option>
            <option value="local">Local (swap nearby)</option>
          </select></label>
          {field('requester', 'School or display name')}
          {shared}
          <button className="primary">Post request</button>
        </form>
      )}

      {view === 'list' && (
        <form className="panel ex-form" onSubmit={submit('listings')}>
          {field('donor', 'Donor display name')}
          {shared}
          {field('edition_year', 'Edition year', { type: 'number', min: 1990, max: 2027, defaultValue: 2022, minLength: undefined })}
          {select('condition', 'Condition', CONDITIONS)}
          <button className="primary">List book</button>
        </form>
      )}

      {view === 'mine' && <MyItems />}

      {view === 'deliveries' && <ReportButton />}
      {view === 'deliveries' && (deliveries.length === 0
        ? <p className="subtext">No deliveries yet.</p>
        : deliveries.map(d => (
          <div className="panel ex-card" key={d.id}>
            <div className="ex-row"><b>{d.quantity} × {d.title} → {d.requester}</b><span className="band">{d.status}</span></div>
            <p>From {d.donor} · listed as {d.condition} · {d.credits} credits</p>
            {d.mode === 'impact' && <Learning deliveryId={d.id} status={d.status} />}
            {d.status === 'pending' && (
              <div className="ex-tabs">
                <span className="subtext">Recipient: condition received?</span>
                {[...CONDITIONS, 'Not usable'].map(c => (
                  <button key={c} className="refresh" onClick={() => run(async () => {
                    await call(`/deliveries/${d.id}/confirm`, { received_condition: c }); await load();
                  })}>{c}</button>
                ))}
              </div>
            )}
          </div>
        )))}
    </section>
  );
}
