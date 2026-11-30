import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ChevronRight, Compass, GraduationCap, HeartHandshake, Repeat } from 'lucide-react';
import type { ActivityView } from './Exchange';
import Nigeria from './Nigeria';
import ReportButton from './ReportButton';
import { RegionOptions } from './Regions';
import { PRICES } from './api';
import { levelName } from './education';
import './exchange.css';
import './hub.css';

const X = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api/exchange`;
const CATEGORIES = ['Books', 'Past questions', 'Materials'] as const;
const PRICE_BASE: Record<string, number> = { Low: 10, Medium: 20, High: 30 };

export type HubTab = 'home' | 'donate' | 'local' | 'explore';
type Country = { entity: string; priority_index: number | null };
type Need = { band: string; multiplier: number; score: number | null; reason: string; confidence: string; rates?: Record<string, number> };
type Req = { id: number; mode: 'impact' | 'local'; requester: string; country: string; area: string; title: string;
  level: string; syllabus: string; category: string; price: string; remaining: number; verified: number; need: Need };
type Delivery = { id: number; country: string; area: string; mode: string; category: string; quantity: number; status: string };
type Stats = { books_reused: number; credits_released: number; fulfilment_rate: number | null; usable_rate: number | null };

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

function useData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setData(null); setError('');
    call<T>(path).then(d => current && setData(d)).catch(() => current && setError('Could not load. Wait a moment and try again.'));
    return () => { current = false; };
  }, [path]);
  return { data, error };
}

const bandClass = (band: string) =>
  `band ${band === 'Critical' ? 'high' : band === 'Moderate' ? 'moderate' : band === 'Low' ? 'lower' : 'insufficient-data'}`;
const sum = (rows: { remaining: number }[]) => rows.reduce((s, r) => s + r.remaining, 0);

export function Splash() {
  const [show, setShow] = useState(true);
  useEffect(() => { const t = setTimeout(() => setShow(false), 2600); return () => clearTimeout(t); }, []);
  if (!show) return null;
  return (
    <div className="splash" role="status">
      <div className="splash-stage" aria-hidden="true">
        <span className="ring" />
        <span className="orbit">
          <span className="book one"><BookOpen size={26} /></span>
          <span className="book two"><BookOpen size={26} /></span>
        </span>
        <span className="core"><GraduationCap size={36} /></span>
      </div>
      <h2 aria-label="Edu-Ex">{'Edu-Ex'.split('').map((letter, i) => (
        <span key={i} aria-hidden="true" style={{ animationDelay: `${0.35 + i * 0.08}s` }}>{letter}</span>
      ))}</h2>
      <p>Donate or swap learning materials, and send help where it is needed most.</p>
      <i className="loader" aria-hidden="true" />
    </div>
  );
}

export function Home({ go }: { go: (tab: HubTab) => void }) {
  const { data, error } = useData<Req[]>('/requests');
  const urgent = (data ?? []).filter(r => r.mode === 'impact' && r.verified).slice(0, 3);
  const cards = [
    ['donate', <HeartHandshake size={24} />, 'Donate', 'Send books, past questions and materials to schools, highest need first.'],
    ['local', <Repeat size={24} />, 'Exchange', 'See what people near you need, fulfil it and earn credits.'],
    ['explore', <Compass size={24} />, 'Explore', 'See countries in need, unmet demand and our impact so far.'],
  ] as const;
  return (
    <div className="hub">
      <section className="panel needs-hero">
        <span className="eyebrow">NEEDED NOW</span>
        <h2>Schools are waiting for these</h2>
        {error && <p>{error}</p>}
        {!data && !error && <p>Loading needs…</p>}
        {data && urgent.length === 0 && <p>No open school requests right now.</p>}
        <div className="hub-grid">
          {urgent.map(r => (
            <button key={r.id} className="hub-card" onClick={() => go('donate')}>
              <span className={bandClass(r.need.band)}>{r.need.band} · {r.need.multiplier}x</span>
              <b>{r.remaining} × {r.title}</b>
              <small>{r.requester} · {r.area}, {r.country}</small>
            </button>
          ))}
        </div>
      </section>
      <div className="hub-grid">
        {cards.map(([tab, icon, title, text]) => (
          <button key={tab} className="hub-card action" onClick={() => go(tab)}>
            {icon}<b>{title}</b><small>{text}</small><ChevronRight size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** One request plus an inline form that lists the item and sends it in one step. */
function NeedCard({ request, openActivity }: { request: Req; openActivity: (v: ActivityView) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const donor = String(form.get('donor')).trim();
    if (donor.toLowerCase() === request.requester.toLowerCase()) { setMessage('You cannot fulfil your own request.'); return; }
    setBusy(true); setMessage('');
    try {
      const listing = await call<{ id: number }>('/listings', {
        donor, country: request.mode === 'local' ? request.country : String(form.get('country')), area: request.mode === 'local' ? request.area : String(form.get('area')),
        title: request.title, level: request.level, syllabus: request.syllabus, category: request.category, price: request.price,
        edition_year: Number(form.get('edition_year')), condition: form.get('condition'), quantity: Number(form.get('quantity')),
      });
      await call('/deliveries', { request_id: request.id, listing_id: listing.id });
      openActivity('deliveries');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send.');
      setBusy(false);
    }
  };

  return (
    <div className="panel ex-card">
      <div className="ex-row">
        <b>{request.remaining} × {request.title} ({levelName(request.country, request.level)}, {request.syllabus})</b>
        <span className="band">{request.category}</span>
      </div>
      <p>{request.requester} · {request.area}, {request.country}</p>
      <p>Earn about <b>{request.mode === 'impact' ? request.need.rates?.[request.price] : PRICE_BASE[request.price]} credits</b> per item (Like New).</p>
      {!request.verified ? <p>Awaiting school verification by an admin under My activity.</p>
        : !open ? <button className="primary" onClick={() => setOpen(true)}>Fulfil this request</button>
        : (
          <form className="ex-form" onSubmit={submit}>
            <label>Your display name<input name="donor" required minLength={2} maxLength={60} /></label>
            {request.mode === 'impact' && <label>Your country (donate from anywhere)<input name="country" list="all-countries" defaultValue={request.country} required minLength={2} maxLength={60} /></label>}
            {request.mode === 'impact' && <label>Your area or town<input name="area" required minLength={2} maxLength={60} /></label>}
            <label>Quantity<input name="quantity" type="number" min={1} max={request.remaining} defaultValue={1} required /></label>
            <label>Edition or exam year<input name="edition_year" type="number" min={1990} max={2027} defaultValue={2024} required /></label>
            <label>Condition<select name="condition" defaultValue="Good"><option>Like New</option><option>Good</option><option>Acceptable</option></select></label>
            <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send and earn credits'}</button>
          </form>
        )}
      {message && <p className="ex-message" role="alert">{message}</p>}
      {request.mode === 'local' && <p>Meet only at a public place such as a school or library. Under-18s need a guardian.</p>}
    </div>
  );
}

function CountryDonation({ country, requests, openActivity }:
  { country: string; requests: Req[]; openActivity: (v: ActivityView) => void }) {
  const { data: need, error } = useData<Need>(`/need/${encodeURIComponent(country)}`);
  const [category, setCategory] = useState<string>('Books');
  const here = requests.filter(r => r.mode === 'impact' && r.country === country);
  const shown = here.filter(r => r.category === category);
  return (
    <>
      <section className="panel">
        <div className="ex-row"><h3>{country}</h3>{need && country !== 'Nigeria' && <span className={bandClass(need.band)}>{need.band} · {need.multiplier}x</span>}</div>
        <p className="subtext">{error || (country === 'Nigeria' ? 'Nigeria also has state scores. Credits on each request average the country and state scores.'
          : need ? `${need.reason} Data confidence: ${need.confidence}.` : 'Loading…')}</p>
      </section>
      <div className="hub-grid">
        {CATEGORIES.map(c => (
          <button key={c} className={`hub-card ${c === category ? 'selected' : ''}`} onClick={() => setCategory(c)}>
            <b>{c}</b>
            <small>{sum(here.filter(r => r.category === c))} requested here</small>
          </button>
        ))}
      </div>
      <p className="subtext">{country === 'Nigeria' ? 'Each area has its own credit rate, shown on the request. See Need scores for why.'
        : need?.rates && `Credits per item: ${PRICES.map(([k, label]) => `${need.rates![k]} (${label})`).join(', ')}.`}
        {' '}Rates are for Like New; Good earns 90% and Acceptable 75%. Credits have no cash value.</p>
      {shown.length === 0 && <p className="subtext">No open {category.toLowerCase()} requests in {country} yet.</p>}
      {[...shown].sort((a, b) => a.area.localeCompare(b.area)).map(r => <NeedCard key={r.id} request={r} openActivity={openActivity} />)}
    </>
  );
}

export function Donate({ countries, openActivity }: { countries: Country[]; openActivity: (v: ActivityView) => void }) {
  const { data, error } = useData<Req[]>('/requests');
  const [country, setCountry] = useState('');
  const [query, setQuery] = useState('');
  const ranked = countries.filter(c => c.priority_index !== null);
  const requests = data ?? [];
  const listed = ranked
    .map((c, i) => ({ ...c, rank: i + 1, open: sum(requests.filter(r => r.mode === 'impact' && r.country === c.entity)) }))
    .filter(c => c.entity.toLowerCase().includes(query.toLowerCase()))
    .filter(c => query || c.open > 0 || c.rank <= 10);

  if (country) {
    return (
      <div className="hub">
        <button className="refresh back" onClick={() => setCountry('')}>← All countries</button>
        <CountryDonation country={country} requests={requests} openActivity={openActivity} />
        {country === 'Nigeria' && <Nigeria />}
        <button className="text-button" onClick={() => openActivity('request')}>Are you a school? Post a request</button>
      </div>
    );
  }
  return (
    <div className="hub">
      <p className="subtext">Choose where to donate, from anywhere in the world. Countries are in priority order, and credits follow the recipient's need.</p>
      <div className="searchbox"><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search all countries…" /></div>
      {error && <p className="subtext">{error}</p>}
      {listed.map(c => {
        const areas = [...new Set(requests.filter(r => r.mode === 'impact' && r.country === c.entity).map(r => r.area))];
        return (
          <button key={c.entity} className="hub-row" onClick={() => setCountry(c.entity)}>
            <span className="rank">#{c.rank}</span>
            <span><b>{c.entity}</b><small>{areas.length ? areas.join(', ') : 'No open requests yet'}</small></span>
            <span>{c.priority_index?.toFixed(0)}/100<small>{c.open} requested</small></span>
            <ChevronRight size={16} />
          </button>
        );
      })}
    </div>
  );
}

export function LocalExchange({ countries, openActivity }: { countries: Country[]; openActivity: (v: ActivityView) => void }) {
  const { data, error } = useData<Req[]>('/requests');
  const [country, setCountry] = useState('Nigeria');
  const [area, setArea] = useState('Ikeja');
  const near = (data ?? []).filter(r => r.mode === 'local' && r.country === country
    && r.area.toLowerCase().includes(area.split(',')[0].trim().toLowerCase()));
  return (
    <div className="hub">
      <section className="panel ex-form">
        <label>Country<select value={country} onChange={e => setCountry(e.target.value)}>
          {countries.map(c => c.entity).sort().map(c => <option key={c}>{c}</option>)}
        </select></label>
        {country !== 'Nigeria' && <RegionOptions country={country} />}
        <label>Your area<input list={country === 'Nigeria' ? 'ng-places' : 'region-places'} value={area} onChange={e => setArea(e.target.value)} placeholder="e.g. Ikeja" /></label>
        <button type="button" className="primary" onClick={() => openActivity('request')}>I need something</button>
      </section>
      <h3>Needed {area.trim() ? `in ${area.trim()}` : `across ${country}`}</h3>
      {error && <p className="subtext">{error}</p>}
      {data && near.length === 0 && <p className="subtext">Nothing requested here yet. Try another area, or post what you need.</p>}
      {near.map(r => <NeedCard key={r.id} request={r} openActivity={openActivity} />)}
      <p className="subtext">Local swaps earn credits by item price: 10, 20 or 30 (less for used condition). Spend them under Credits &amp; books.</p>
    </div>
  );
}

export function Explore({ countries, go }: { countries: Country[]; go: (tab: 'countries') => void }) {
  const requests = useData<Req[]>('/requests').data ?? [];
  const deliveries = useData<Delivery[]>('/deliveries').data ?? [];
  const { data: stats, error } = useData<Stats>('/stats');

  const places = new Map<string, { country: string; area: string; requested: number; delivered: number; score: number | null }>();
  const place = (country: string, area: string) => {
    const key = `${country}|${area}`.toLowerCase();
    if (!places.has(key)) {
      places.set(key, { country, area, requested: 0, delivered: 0,
        score: countries.find(c => c.entity === country)?.priority_index ?? null });
    }
    return places.get(key)!;
  };
  requests.forEach(r => { const p = place(r.country, r.area); p.requested += r.remaining; p.score = r.need.score; });
  deliveries.filter(d => d.status === 'released').forEach(d => { place(d.country, d.area).delivered += d.quantity; });
  const rows = [...places.values()].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.requested - a.requested);

  const download = () => {
    const quote = (v: unknown) => {
      const text = String(v ?? '');
      return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
    };
    const lines = [['Country', 'Area', 'Need score', 'Open requested items', 'Delivered items'],
      ...rows.map(r => [r.country, r.area, r.score?.toFixed(1), r.requested, r.delivered])];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.map(l => l.map(quote).join(',')).join('\n')], { type: 'text/csv' }));
    link.download = 'edu-ex-demand.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="hub">
      {error && <p className="subtext">{error}</p>}
      <div className="detail-grid ex-stats">
        <div><span>Items reused</span><b>{stats?.books_reused ?? '—'}</b></div>
        <div><span>Items still needed</span><b>{sum(requests)}</b></div>
        <div><span>Fulfilment rate</span><b>{stats?.fulfilment_rate != null ? `${stats.fulfilment_rate}%` : '—'}</b></div>
        <div><span>Usable delivery rate</span><b>{stats?.usable_rate != null ? `${stats.usable_rate}%` : '—'}</b></div>
      </div>
      <ReportButton />
      <section className="panel">
        <div className="ex-row"><h3>Where to reach next</h3><button className="refresh" onClick={download}>Download CSV</button></div>
        <p className="subtext">Current demand and deliveries, ordered by need score. Areas that match a region average the country score with a regional score, so compare them with care. This is a live view, not a forecast. Includes sample data.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>COUNTRY</th><th>AREA</th><th>NEED</th><th>OPEN</th><th>SENT</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={`${r.country}|${r.area}`}><td><b>{r.country}</b></td><td>{r.area}</td><td>{r.score?.toFixed(0) ?? '—'}</td><td>{r.requested}</td><td>{r.delivered}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
      <section className="panel">
        <h3>Countries in greatest need</h3>
        {countries.filter(c => c.priority_index !== null).slice(0, 10).map((c, i) => (
          <div className="bar-row" key={c.entity}>
            <span>{i + 1}. {c.entity}</span><i><u style={{ width: `${c.priority_index}%` }} /></i><b>{c.priority_index?.toFixed(0)}</b>
          </div>
        ))}
        <button className="text-button" onClick={() => go('countries')}>Explore all country data</button>
      </section>
    </div>
  );
}
