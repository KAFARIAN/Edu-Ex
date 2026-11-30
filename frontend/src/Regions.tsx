import { useEffect, useState } from 'react';
import { call, PRICES } from './api';

type Region = { region: string; years: number; year: number; score: number; band: string; multiplier: number;
  region_score: number; rates: Record<string, number> };
type Data = { country_score: number | null; regions: Region[] };

function useRegions(country: string) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setData(null); setError('');
    call<Data>(`/regions/${encodeURIComponent(country)}`).then(d => current && setData(d))
      .catch(() => current && setError('Could not load. Wait a moment and try again.'));
    return () => { current = false; };
  }, [country]);
  return { data, error };
}

/** Suggestions for any input with list="region-places". */
export function RegionOptions({ country }: { country: string }) {
  const { data } = useRegions(country);
  return <datalist id="region-places">{data?.regions.map(r => <option key={r.region} value={r.region} />)}</datalist>;
}

export default function Regions({ country }: { country: string }) {
  const { data, error } = useRegions(country);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  if (!data) return <p className="subtext">{error || 'Loading regions…'}</p>;
  if (data.regions.length === 0) {
    return <p className="subtext">No regional data for {country}, so the whole country uses one score.</p>;
  }
  const shown = data.regions.map((r, i) => ({ ...r, rank: i + 1 }))
    .filter(r => r.region.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="hub">
      <h3>Regions, highest need first</h3>
      <p className="subtext">
        {data.country_score === null
          ? 'There is no country score, so credits use the region score alone.'
          : `Credits use the average of the country score (${data.country_score.toFixed(0)}) and the region score.`}
        {' '}The region score compares mean years of schooling with all regions worldwide. It is one measure and a formula, not AI.
        Source: Global Data Lab, Subnational HDI.
      </p>
      <div className="searchbox"><input aria-label="Search regions" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search a region…" /></div>
      {shown.length === 0 && <p className="subtext">No region matches that search.</p>}
      {shown.map(r => (
        <div className="hub" key={r.region}>
          <button className="hub-row" aria-expanded={picked === r.region} onClick={() => setPicked(picked === r.region ? '' : r.region)}>
            <span className="rank">#{r.rank}</span>
            <span><b>{r.region}</b><small>{r.years.toFixed(1)} years of schooling ({r.year})</small></span>
            <span>{r.score.toFixed(0)}/100<small>{r.multiplier}x credits</small></span>
            <span>{picked === r.region ? '−' : '+'}</span>
          </button>
          {picked === r.region && (
            <div className="panel ex-card">
              <p>{r.band}. Region score {r.region_score.toFixed(0)}; score used for credits {r.score.toFixed(0)}.</p>
              <div className="hub-grid">
                {PRICES.map(([key, label]) => (
                  <div className="price-box" key={key}><small>{label} item</small><span className="credit">{r.rates[key]} credits</span></div>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
