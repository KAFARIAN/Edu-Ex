import { useEffect, useState, type FormEvent } from 'react';

const URL = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api/learning`;

type Row = { delivery_id: number; baseline: number; baseline_learners: number; followup: number | null;
  followup_learners: number | null; change: number | null };

export default function Learning({ deliveryId, status }: { deliveryId: number; status: string }) {
  const [row, setRow] = useState<Row | null>(null);
  const [error, setError] = useState('');

  const load = () => fetch(URL)
    .then(r => r.json())
    .then((rows: Row[]) => setRow(rows.find(x => x.delivery_id === deliveryId) ?? null))
    .catch(() => setError('Could not load learning records.'));
  useEffect(() => { load(); }, [deliveryId]);

  const save = (step: 'baseline' | 'followup') => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError('');
    try {
      const res = await fetch(`${URL}/${deliveryId}/${step}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ average: Number(data.get('average')), learners: Number(data.get('learners')) }),
      });
      if (!res.ok) {
        const detail = (await res.json().catch(() => null))?.detail;
        throw new Error(typeof detail === 'string' ? detail : 'Please check the numbers.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    }
  };

  if (status === 'disputed') return null;
  const step = !row ? 'baseline' : row.followup === null && status === 'released' ? 'followup' : null;

  return (
    <div className="ex-match">
      <p><b>Learning tracker:</b>{' '}
        {!row ? 'No starting score yet.'
          : row.followup === null
            ? `Before: ${row.baseline}% (${row.baseline_learners} learners). Follow-up: Pending.`
            : `Before: ${row.baseline}% (${row.baseline_learners} learners). After: ${row.followup}% (${row.followup_learners} learners). Change: ${row.change! > 0 ? '+' : ''}${row.change} points.`}
      </p>
      {step && (
        <form key={step} className="ex-form" onSubmit={save(step)}>
          <label>{step === 'baseline' ? 'Class average before (%)' : 'Class average after (%)'}
            <input name="average" type="number" min={0} max={100} step="any" required />
          </label>
          <label>Learners assessed<input name="learners" type="number" min={1} max={5000} required /></label>
          <button className="refresh">{step === 'baseline' ? 'Save starting score' : 'Save follow-up score'}</button>
        </form>
      )}
      {row?.followup != null && <p>A change in scores does not by itself prove the books caused it.</p>}
      {error && <p className="ex-message" role="alert">{error}</p>}
    </div>
  );
}
