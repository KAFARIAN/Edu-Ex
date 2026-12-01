import { useEffect, useState, type FormEvent } from 'react';
import { request } from './api';

type Row = { delivery_id: number; baseline: number; baseline_learners: number; followup: number | null;
  followup_learners: number | null; change: number | null };

export default function Learning({ deliveryId, status, canEdit }: { deliveryId: number; status: string; canEdit: boolean }) {
  const [row, setRow] = useState<Row | null>(null);
  const [error, setError] = useState('');

  const load = () => request<Row[]>('/api/learning')
    .then(rows => setRow(rows.find(x => x.delivery_id === deliveryId) ?? null))
    .catch(() => setError('Could not load learning records.'));
  useEffect(() => { load(); }, [deliveryId]);

  const save = (step: 'baseline' | 'followup') => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError('');
    try {
      await request(`/api/learning/${deliveryId}/${step}`,
        { average: Number(data.get('average')), learners: Number(data.get('learners')) });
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
      {step && canEdit && (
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
