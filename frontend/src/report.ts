import { call } from './api';
import { levelName } from './education';

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

type Delivery = { id: number; created: string; mode: string; country: string; area: string; requester: string; donor: string;
  title: string; category: string; level: string; quantity: number; credits: number; status: string };
type Score = { delivery_id: number; baseline: number; followup: number | null; change: number | null; baseline_learners: number };

/** Spreadsheet of every delivery with its learning results. Text starting like a formula is neutralised. */
export async function downloadImpactReport() {
  const [deliveries, res] = await Promise.all([call<Delivery[]>('/deliveries'), fetch(`${API}/api/learning`)]);
  if (!res.ok) throw new Error('Could not load learning records.');
  const scores: Score[] = await res.json();
  const quote = (v: unknown) => {
    const text = String(v ?? '');
    return `"${(typeof v === 'string' && /^\s*[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  const header = ['Delivery', 'Date (UTC)', 'Mode', 'Country', 'Area', 'Recipient', 'Donor', 'Item', 'Type', 'Class',
    'Quantity', 'Credits', 'Status', 'Learners assessed', 'Average before (%)', 'Average after (%)', 'Change (points)'];
  const rows = deliveries.map(d => {
    const s = scores.find(x => x.delivery_id === d.id);
    return [d.id, d.created, d.mode, d.country, d.area, d.requester, d.donor, d.title, d.category,
      levelName(d.country, d.level), d.quantity, d.credits, d.status,
      s?.baseline_learners, s?.baseline, s?.followup, s?.change];
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['﻿' + [header, ...rows].map(r => r.map(quote).join(',')).join('\n')], { type: 'text/csv' }));
  link.download = 'edu-ex-impact-report.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
