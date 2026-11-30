import { useEffect, useState, type FormEvent } from 'react';
import './exchange.css';
import Learning from './Learning';
import { PRICES } from './api';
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

export type ActivityView = 'requests' | 'request' | 'list' | 'deliveries';

export default function Exchange({ countries, initialView = 'requests' }: { countries: { entity: string }[]; initialView?: ActivityView }) {
  const [view, setView] = useState<ActivityView>(initialView);
  const [requests, setRequests] = useState<Req[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [message, setMessage] = useState('');
  const [formCountry, setFormCountry] = useState('Nigeria');

  const load = async () => {
    const [r, d, s] = await Promise.all([call<Req[]>('/requests'), call<Delivery[]>('/deliveries'), call<Stats>('/stats')]);
    setRequests(r); setDeliveries(d); setStats(s);
  };
  const run = async (action: () => Promise<void>) => {
    setMessage('');
    try { await action(); } catch (e) { setMessage(e instanceof Error ? e.message : 'Something went wrong.'); }
  };
  useEffect(() => { run(load); }, []);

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
      {field('area', 'Area or town (no home address)', { list: formCountry === 'Nigeria' ? 'ng-places' : undefined, placeholder: formCountry === 'Nigeria' ? 'e.g. Ikeja, Lagos' : 'Town or district' })}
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
        {([['requests', 'Requests'], ['request', 'Post a request'], ['list', 'List an item'], ['deliveries', 'Deliveries']] as const)
          .map(([key, label]) => (
            <button key={key} className={view === key ? 'primary' : 'refresh'} onClick={() => { setView(key); setMessage(''); }}>
              {label}
            </button>
          ))}
      </div>
      <p className="subtext">Demo with sample data. One credit rule for every country, based on the recipient's need. Credits have no cash value.</p>
      {message && <p className="ex-message" role="status">{message}</p>}

      {view === 'requests' && requests.map(r => (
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
            : <button className="refresh" onClick={() => run(async () => { await call(`/requests/${r.id}/verify`, {}); await load(); })}>
                Awaiting verification — verify (demo admin)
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
