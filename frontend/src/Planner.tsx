import { useState } from 'react';

type Row = { entity: string; priority_index: number | null; data_confidence?: string };

const FIELDS = [
  ['budget', 'Budget (USD)'],
  ['topN', 'Number of priority countries'],
  ['books', 'Books per student'],
  ['years', 'Planning period (years)'],
  ['yearlyCost', 'Cost of a one-year book (USD)'],
  ['reusableCost', 'Cost of a reusable book (USD)'],
  ['lifespan', 'Reusable book lifespan (years)'],
  ['lossPct', 'Reusable books lost or damaged per year (%)'],
  ['weight', 'Weight per book (kg)'],
] as const;

type Key = (typeof FIELDS)[number][0];

// Illustrative starting values, NOT sourced figures. Replace once you have sources.
const DEFAULTS: Record<Key, number> = {
  budget: 1000000, topN: 5, books: 4, years: 4, yearlyCost: 2,
  reusableCost: 4, lifespan: 4, lossPct: 10, weight: 0.3,
};

const num = (n: number) => Math.round(n).toLocaleString();

export default function Planner({ countries }: { countries: Row[] }) {
  const [v, setV] = useState(DEFAULTS);

  const years = Math.max(1, v.years);
  const purchases = Math.ceil(years / Math.max(1, v.lifespan));
  // Copies bought per book slot over the period, including replacements for losses.
  const reusableSets = purchases + (v.lossPct / 100) * (years - purchases);
  const yearlyPerStudent = v.books * v.yearlyCost * years;
  const reusablePerStudent = v.books * v.reusableCost * reusableSets;
  const kgAvoidedPerStudent = v.books * v.weight * (years - reusableSets);

  const picked = countries.filter(c => c.priority_index !== null).slice(0, Math.max(1, v.topN));
  const totalScore = picked.reduce((s, c) => s + (c.priority_index ?? 0), 0);
  const rows = picked.map(c => {
    const share = totalScore ? (c.priority_index ?? 0) / totalScore : 0;
    const money = v.budget * share;
    const students = reusablePerStudent > 0 ? money / reusablePerStudent : 0;
    return { ...c, money, students };
  });
  const students = rows.reduce((s, r) => s + r.students, 0);
  const saved = students * (yearlyPerStudent - reusablePerStudent);
  const paper = (students * kgAvoidedPerStudent) / 1000;

  return (
    <section className="panel">
      <span className="eyebrow">SDG 12 SCENARIO TOOL</span>
      <h3>Reusable learning materials planner</h3>
      <p className="subtext">
        The budget is split across the highest-priority countries in proportion to their scores. It does not
        account for population size. All costs and weights are editable assumptions, not measured data.
      </p>
      <div className="planner-inputs">
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input type="number" min={0} step="any" value={v[key]}
              onChange={e => setV({ ...v, [key]: Math.max(0, Number(e.target.value)) })} />
          </label>
        ))}
      </div>
      <div className="detail-grid planner-results">
        <div><span>Students supplied (reusable)</span><b>{num(students)}</b><small>For {years} years</small></div>
        <div><span>{saved >= 0 ? 'Money saved' : 'Extra cost'}</span><b>${num(Math.abs(saved))}</b><small>Against yearly books for the same students</small></div>
        <div><span>{paper >= 0 ? 'Material avoided' : 'Extra material'}</span><b>{num(Math.abs(paper))} t</b><small>Estimated from book weight</small></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>COUNTRY</th><th>PRIORITY INDEX</th><th>DATA CONFIDENCE</th><th>ALLOCATION</th><th>STUDENTS</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.entity}>
                <td><b>{r.entity}</b></td>
                <td>{r.priority_index?.toFixed(1)}</td>
                <td>{r.data_confidence ?? '—'}</td>
                <td>${num(r.money)}</td>
                <td>{num(r.students)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
