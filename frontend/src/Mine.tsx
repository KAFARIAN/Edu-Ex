import { useEffect, useState, type FormEvent } from 'react';
import { call } from './api';
import { levelName } from './education';

type Item = { id: number; title: string; level: string; country: string; area: string; quantity: number;
  category: string; remaining?: number; available?: number; verified?: number; condition?: string };
type Mine = { requests: Item[]; listings: Item[] };

export default function MyItems() {
  const [name, setName] = useState('');
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  const [shown, setShown] = useState('');
  useEffect(() => {
    if (!shown) return;
    let current = true;
    setData(null); setError('');
    call<Mine>(`/mine?name=${encodeURIComponent(shown)}`)
      .then(d => current && setData(d)).catch(() => current && setError('Could not load. Try again.'));
    return () => { current = false; };
  }, [shown]);
  const search = (e: FormEvent) => { e.preventDefault(); setShown(name.trim()); };

  const card = (i: Item, status: string) => (
    <div className="panel ex-card" key={i.id}>
      <div className="ex-row"><b>{i.title} ({levelName(i.country, i.level)})</b><span className="band">{i.category}</span></div>
      <p>{i.area}, {i.country} · {status}</p>
    </div>
  );

  return (
    <div className="hub">
      <form className="panel ex-form" onSubmit={search}>
        <label>Your school or display name<input value={name} onChange={e => setName(e.target.value)} required minLength={2} maxLength={60} /></label>
        <button className="primary">Show my items</button>
      </form>
      <p className="subtext">Demo only: there is no login, so anyone who knows a name can see its items.</p>
      {error && <p className="ex-message" role="alert">{error}</p>}
      {shown && !data && !error && <p className="subtext">Loading…</p>}
      {data && (
        <>
          <h3>Requests by {shown}</h3>
          {data.requests.length === 0 && <p className="subtext">No requests under this name.</p>}
          {data.requests.map(r => card(r, `${r.remaining} of ${r.quantity} still needed · ${r.verified ? 'verified' : 'awaiting verification'}`))}
          <h3>Items listed by {shown}</h3>
          {data.listings.length === 0 && <p className="subtext">No listings under this name.</p>}
          {data.listings.map(l => card(l, `${l.available} of ${l.quantity} not yet sent · ${l.condition}`))}
        </>
      )}
    </div>
  );
}
