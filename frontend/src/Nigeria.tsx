import { useEffect, useState } from 'react';
import { call, PRICES } from './api';

type Factor = { label: string; gap: number; effect: number };
type State = { state: string; state_score: number; score: number; band: string; multiplier: number; confidence: string;
  lga_count: number; factors: Factor[]; rates: Record<string, number> };
type Data = { country_score: number; states: State[]; model: { type: string; mean_error: number; source: string } };
type Place = { lga: string; state: string };

const bandClass = (band: string) => `band ${band === 'Critical' ? 'high' : band === 'Moderate' ? 'moderate' : 'lower'}`;

/** Suggestions for any input with list="ng-places". */
export function PlaceOptions() {
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => { call<Place[]>('/nigeria/places').then(setPlaces).catch(() => {}); }, []);
  return <datalist id="ng-places">{places.map(p => <option key={`${p.lga}|${p.state}`} value={`${p.lga}, ${p.state}`} />)}</datalist>;
}

function Detail({ item, lga, countryScore }: { item: State; lga?: string; countryScore: number }) {
  const largest = Math.max(...item.factors.map(f => Math.abs(f.effect)), 1);
  return (
    <div className="panel ex-card">
      <div className="ex-row">
        <h3>{lga ? `${lga}, ${item.state}` : item.state}</h3>
        <span className={bandClass(item.band)}>{item.band} · {item.score.toFixed(0)}/100</span>
      </div>
      {lga && <p>No local government data yet, so this uses the {item.state} State score.</p>}
      <p>State model score {item.state_score.toFixed(0)}, Nigeria country score {countryScore.toFixed(0)}. Credits use the average,
        {' '}{item.score.toFixed(0)}, so they can be compared with other countries.</p>
      <div className="hub-grid">
        {PRICES.map(([key, label]) => (
          <div className="price-box" key={key}><small>{label} item</small><span className="credit">{item.rates[key]} credits</span></div>
        ))}
      </div>
      <p>Why the state model score is what it is (red raises need, green lowers it, compared with the average state):</p>
      {item.factors.map(f => (
        <div className="bar-row" key={f.label}>
          <span>{f.label}: {f.gap.toFixed(0)}%</span>
          <i><u className={f.effect > 0 ? 'up' : 'down'} style={{ width: `${(Math.abs(f.effect) / largest) * 100}%` }} /></i>
          <b>{f.effect > 0 ? '+' : ''}{f.effect.toFixed(1)}</b>
        </div>
      ))}
      <p>Data confidence: {item.confidence}.</p>
    </div>
  );
}

export default function Nigeria() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  useEffect(() => { call<Data>('/nigeria/states').then(setData).catch(() => setError('Could not load. Wait a moment and try again.')); }, []);
  if (!data) return <p className="subtext">{error || 'Loading scores…'}</p>;

  const [first, second] = query.split(',').map(s => s.trim().toLowerCase());
  const searched = data.states.find(s => s.state.toLowerCase() === (second ?? first));
  const chosen = data.states.find(s => s.state === picked);

  return (
    <div className="hub">
      <section className="panel ex-form">
        <label>Find your local government or state
          <input list="ng-places" value={query} placeholder="e.g. Makurdi, Benue"
            onChange={e => { setQuery(e.target.value); setPicked(''); }} />
        </label>
      </section>
      {searched && <Detail countryScore={data.country_score} item={searched} lga={second ? query.split(',')[0].trim() : undefined} />}
      <h3>36 states and the FCT, highest need first</h3>
      <p className="subtext">{data.model.type} model. Source: {data.model.source}. It learns the average of six schooling gaps
        (average difference {data.model.mean_error} points), so it is a proof of concept, not a validated predictor.
        The list shows the blended score used for credits. Averaging is a policy choice, not something the data proves.</p>
      {data.states.map((s, i) => (
        <div key={s.state} className="hub">
          <button className="hub-row" aria-expanded={chosen === s} onClick={() => setPicked(picked === s.state ? '' : s.state)}>
            <span className="rank">#{i + 1}</span>
            <span><b>{s.state}</b><small>{s.lga_count} local governments</small></span>
            <span>{s.score.toFixed(0)}/100<small>{s.multiplier}x credits</small></span>
            <span>{chosen === s ? '−' : '+'}</span>
          </button>
          {chosen === s && <Detail item={s} countryScore={data.country_score} />}
        </div>
      ))}
    </div>
  );
}
