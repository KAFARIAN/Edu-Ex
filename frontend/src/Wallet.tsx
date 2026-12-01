import { useEffect, useState } from 'react';
import { call } from './api';
import { LoginPrompt, sameName, useAuth } from './auth';
import { levelName } from './education';
import './exchange.css';
import './hub.css';

type Order = { id: number; title: string; donor: string; credits: number; status: string };
type Purse = { balance: number; pending: number; orders: Order[] };
type Item = { id: number; donor: string; area: string; country: string; title: string; level: string;
  condition: string; available: number; cost: number };

export default function Wallet() {
  const { me } = useAuth();
  const [purse, setPurse] = useState<Purse | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const user = me?.name ?? '';

  const load = async () => {
    setItems(await call<Item[]>('/shop'));
    setPurse(user ? await call<Purse>('/wallet') : null);
  };
  useEffect(() => { load().catch(() => setMessage('Could not load. Wait a moment and try again.')); }, [user]);

  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true); setMessage('');
    try { await call(path, body); await load(); setMessage(done); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Something went wrong.'); }
    setBusy(false);
  };

  return (
    <div className="hub">
      <section className="panel ex-form">
        {user ? <p className="subtext">Wallet of <b>{user}</b></p> : <LoginPrompt to="see your credits" />}
        <div className="price-box"><small>Balance</small><span className="credit">{purse?.balance ?? '—'} credits</span></div>
        <div className="price-box"><small>Waiting for confirmation</small><span className="credit">{purse?.pending ?? '—'}</span></div>
      </section>
      <p className="subtext">Credits have no cash value. Earn them by donating or swapping, then use them here.</p>
      {message && <p className="ex-message" role="status">{message}</p>}
      {purse?.orders.map(o => (
        <div className="panel ex-card" key={o.id}>
          <div className="ex-row"><b>{o.title} from {o.donor}</b><span className="band">{o.status}</span></div>
          <p>{o.credits} credits</p>
          {o.status === 'pending' && (
            <div className="ex-tabs">
              <button className="refresh" disabled={busy} onClick={() => act(`/orders/${o.id}/confirm`, { received: true }, 'Confirmed. The seller has been credited.')}>I received it</button>
              <button className="refresh" disabled={busy} onClick={() => act(`/orders/${o.id}/confirm`, { received: false }, 'Cancelled. Your credits are back.')}>Cancel and refund</button>
            </div>
          )}
        </div>
      ))}
      <h3>Get items with credits</h3>
      {items.length === 0 && <p className="subtext">Nothing is listed right now.</p>}
      {items.map(i => (
        <div className="panel ex-card" key={i.id}>
          <div className="ex-row"><b>{i.title} ({levelName(i.country, i.level)})</b><span className="credit">{i.cost} credits</span></div>
          <p>{i.condition} · {i.available} available · {i.donor}, {i.area}, {i.country}</p>
          {!user ? <LoginPrompt to="get this item" />
            : sameName(me, i.donor) ? <p>This is your item.</p>
            : <button className="primary" disabled={busy}
                onClick={() => act('/orders', { listing_id: i.id }, 'Reserved. Confirm once you have received it.')}>
                Get with credits
              </button>}
        </div>
      ))}
    </div>
  );
}
