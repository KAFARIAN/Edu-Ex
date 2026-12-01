import { useEffect, useState } from 'react';
import { call } from './api';
import { LoginPrompt, useAuth } from './auth';
import { levelName } from './education';

type Item = { id: number; title: string; level: string; country: string; area: string; quantity: number;
  category: string; remaining?: number; available?: number; verified?: number; condition?: string };
type Mine = { requests: Item[]; listings: Item[] };

export default function MyItems() {
  const { me } = useAuth();
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!me?.name) return;
    let current = true;
    setData(null); setError('');
    call<Mine>('/mine')
      .then(d => current && setData(d)).catch(() => current && setError('Could not load. Try again.'));
    return () => { current = false; };
  }, [me?.name]);

  const card = (i: Item, status: string) => (
    <div className="panel ex-card" key={i.id}>
      <div className="ex-row"><b>{i.title} ({levelName(i.country, i.level)})</b><span className="band">{i.category}</span></div>
      <p>{i.area}, {i.country} · {status}</p>
    </div>
  );

  if (!me?.name) return <LoginPrompt to="see your items" />;
  return (
    <div className="hub">
      {error && <p className="ex-message" role="alert">{error}</p>}
      {!data && !error && <p className="subtext">Loading…</p>}
      {data && (
        <>
          <h3>Requests by {me.name}</h3>
          {data.requests.length === 0 && <p className="subtext">You have not posted any requests.</p>}
          {data.requests.map(r => card(r, `${r.remaining} of ${r.quantity} still needed · ${r.verified ? 'verified' : 'awaiting verification'}`))}
          <h3>Items listed by {me.name}</h3>
          {data.listings.length === 0 && <p className="subtext">You have not listed any items.</p>}
          {data.listings.map(l => card(l, `${l.available} of ${l.quantity} not yet sent · ${l.condition}`))}
        </>
      )}
    </div>
  );
}
