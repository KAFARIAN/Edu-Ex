import { useEffect, useState } from 'react';
import Nigeria from './Nigeria';
import Regions from './Regions';
import { call, PRICES } from './api';
import './hub.css';

type Country = { entity: string; priority_index: number | null; data_confidence?: string };
type Need = { band: string; multiplier: number; reason: string; confidence: string; rates: Record<string, number> };

function Detail({ country }: { country: string }) {
  const [need, setNeed] = useState<Need | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    call<Need>(`/need/${encodeURIComponent(country)}`).then(setNeed)
      .catch(() => setError('Could not load. Wait a moment and try again.'));
  }, [country]);

  return (
    <>
      <section className="panel ex-card">
        <div className="ex-row">
          <h3>{country}</h3>
          {need && <span className="band">{need.band} · {need.multiplier}x credits</span>}
        </div>
        <p>{error || (need ? `${need.reason} Data confidence: ${need.confidence}.` : 'Loading…')}</p>
        {need && (
          <div className="hub-grid">
            {PRICES.map(([key, label]) => (
              <div className="price-box" key={key}><small>{label} item</small><span className="credit">{need.rates[key]} credits</span></div>
            ))}
          </div>
        )}
      </section>
      {country === 'Nigeria'
        ? <><h3>State scores</h3><Nigeria /></>
        : <Regions country={country} />}
    </>
  );
}

export default function Scores({ countries }: { countries: Country[] }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => { call<Record<string, number>>('/regions').then(setCounts).catch(() => {}); }, []);

  if (picked) {
    return (
      <div className="hub">
        <button className="refresh back" onClick={() => setPicked('')}>← All countries</button>
        <Detail country={picked} />
      </div>
    );
  }

  // The list arrives ordered by score, with unscored countries last.
  const shown = countries.map((c, i) => ({ ...c, rank: i + 1 }))
    .filter(c => c.entity.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="hub">
      <p className="subtext">Countries and territories, highest need first. Choose one to see its score and credit rates.
        Open a country to see its regions where data exists.</p>
      <div className="searchbox"><input aria-label="Search countries" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search a country…" /></div>
      {shown.length === 0 && <p className="subtext">No country matches that search.</p>}
      {shown.map(c => (
        <button key={c.entity} className="hub-row" onClick={() => { setPicked(c.entity); window.scrollTo({ top: 0 }); }}>
          <span className="rank">{c.priority_index === null ? '—' : `#${c.rank}`}</span>
          <span><b>{c.entity}</b><small>{c.entity === 'Nigeria' ? 'State and local government scores' : counts[c.entity] ? `${counts[c.entity]} regions` : 'Country score only'}</small></span>
          <span>{c.priority_index === null ? 'No score' : `${c.priority_index.toFixed(0)}/100`}
            <small>{c.priority_index !== null && c.data_confidence === 'Low' ? 'Low confidence' : ''}</small></span>
          <span>›</span>
        </button>
      ))}
    </div>
  );
}
