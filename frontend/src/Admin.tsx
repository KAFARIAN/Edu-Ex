import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from './api';
import { LoginPrompt, useAuth } from './auth';
import './exchange.css';
import './hub.css';

type Version = { id: number; source: string; year: number; active: number; created: string };
type School = { id: number; requester: string; area: string; country: string; title: string; quantity: number };
type Overview = { source: string; mean_error: number; versions: Version[]; original_active: boolean; schools: School[] };
type Preview = { mean_error: number; rows: { state: string; old: number; new: number; change: number }[] };

const api = <T,>(path: string, body?: unknown, method?: string) => request<T>(`/api/admin${path}`, body, method);

export default function Admin() {
  const { me } = useAuth();
  if (!me?.is_admin) return <div className="hub exchange"><LoginPrompt to="use the admin screen" /></div>;
  return <Dashboard />;
}

function Dashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [source, setSource] = useState('');
  const [year, setYear] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const run = useCallback(async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? 'Your session ended. Log in again on the Account page.' : (e as Error).message);
    } finally {
      setBusy('');
    }
  }, []);

  const load = useCallback(async () => setData(await api<Overview>('/overview')), []);
  useEffect(() => { run('Loading…', load); }, [run, load]);

  const download = () => run('Preparing file…', async () => {
    const { csv: text } = await api<{ csv: string }>('/template');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    link.download = 'nigeria-state-data.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  });

  const choose = (file?: File) => {
    setPreview(null);
    setCsv('');
    setFileName('');
    if (!file) return;
    run('Checking and training…', async () => {
      if (file.size > 20000) throw new Error('That file is too large. Use the downloaded template.');
      const text = await file.text();
      setPreview(await api<Preview>('/preview', { csv: text }));
      setCsv(text);
      setFileName(file.name);
    });
  };

  const approve = (event: React.FormEvent) => {
    event.preventDefault();
    run('Updating the model…', async () => {
      await api('/apply', { csv, source, year: Number(year) });
      setPreview(null);
      setCsv('');
      setSource('');
      setYear('');
      await load();
      setMessage('Model updated. The new scores are now live.');
    });
  };

  const restore = (id: number) => run('Restoring…', async () => {
    await api(`/restore/${id}`, undefined, 'POST');
    setPreview(null);
    await load();
    setMessage('Version restored.');
  });

  const verify = (id: number) => run('Verifying…', async () => {
    await api(`/schools/${id}/verify`, undefined, 'POST');
    await load();
    setMessage('School verified.');
  });

  const changed = preview?.rows.filter(r => r.change !== 0) ?? [];

  return (
    <div className="hub exchange">
      <div className="ex-row">
        <p className="subtext" role="status">{busy || message || 'Logged in as admin.'}</p>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}

      <section className="panel">
        <h3>1. Data in use</h3>
        <p className="subtext">{data ? `${data.source}. 37 states. Mean difference from the scoring rule: ${data.mean_error} points.` : 'Loading…'}</p>
        <button className="refresh admin-button" onClick={download} disabled={!!busy}>Download this data (CSV)</button>
      </section>

      <section className="panel">
        <h3>2. Feed new data</h3>
        <p className="subtext">Edit the downloaded file with new completion and attendance rates (0–100), keep the column names, then upload it. Nothing changes until you approve.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Upload CSV" disabled={!!busy}
          onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
        {preview && (
          <>
            <p className="subtext"><b>{fileName}</b> passed the checks. {changed.length ? `${changed.length} state score(s) would change.` : 'No state score would change.'} New mean difference: {preview.mean_error} points.</p>
            <div className="table-wrap"><table>
              <thead><tr><th>STATE</th><th>NOW</th><th>NEW</th><th>CHANGE</th></tr></thead>
              <tbody>{(changed.length ? changed : preview.rows).slice(0, 37).map(r => (
                <tr key={r.state}><td><b>{r.state}</b></td><td>{r.old}</td><td>{r.new}</td><td>{r.change > 0 ? '+' : ''}{r.change}</td></tr>
              ))}</tbody>
            </table></div>
            <form className="ex-form admin-approve" onSubmit={approve}>
              <label>Data source<input value={source} onChange={e => setSource(e.target.value)} required minLength={3} maxLength={150} placeholder="Name of the survey or report" /></label>
              <label>Data year<input type="number" value={year} onChange={e => setYear(e.target.value)} required min={1990} max={2027} /></label>
              <button className="primary" disabled={!!busy}>Approve and update model</button>
              <button type="button" className="refresh admin-button" onClick={() => setPreview(null)}>Cancel</button>
            </form>
          </>
        )}
      </section>

      <section className="panel">
        <h3>3. Versions</h3>
        <div className="ex-row admin-item">
          <span>Original survey data (2021)</span>
          {data?.original_active ? <span className="band">In use</span>
            : <button className="refresh admin-button" onClick={() => restore(0)} disabled={!!busy}>Restore</button>}
        </div>
        {data?.versions.map(v => (
          <div className="ex-row admin-item" key={v.id}>
            <span>{v.source} ({v.year}) · uploaded {v.created.slice(0, 10)}</span>
            {v.active ? <span className="band">In use</span>
              : <button className="refresh admin-button" onClick={() => restore(v.id)} disabled={!!busy}>Restore</button>}
          </div>
        ))}
      </section>

      <section className="panel">
        <h3>Schools awaiting verification</h3>
        {data && data.schools.length === 0 && <p className="subtext">None right now.</p>}
        {data?.schools.map(s => (
          <div className="ex-row admin-item" key={s.id}>
            <span><b>{s.requester}</b> · {s.area}, {s.country} · {s.quantity} × {s.title}</span>
            <button className="refresh admin-button" onClick={() => verify(s.id)} disabled={!!busy}>Verify school</button>
          </div>
        ))}
      </section>
    </div>
  );
}
