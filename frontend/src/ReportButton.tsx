import { useState } from 'react';
import { downloadImpactReport } from './report';

export default function ReportButton() {
  const [error, setError] = useState('');
  return (
    <div>
      <button type="button" className="refresh"
        onClick={() => { setError(''); downloadImpactReport().catch(() => setError('Could not build the report. Try again.')); }}>
        Download impact report (CSV)
      </button>
      {error && <p className="ex-message" role="alert">{error}</p>}
    </div>
  );
}
