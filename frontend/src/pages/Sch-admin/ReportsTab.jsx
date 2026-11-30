import { FileBarChart } from 'lucide-react';

export default function ReportsTab() {
  return (
    <div className="sa-card">
      <div className="sa-empty" style={{ minHeight: '300px' }}>
        <FileBarChart size={48} style={{ color: 'var(--sa-primary)', marginBottom: 12 }} />
        <h4 style={{ fontSize: '18px', fontWeight: 'bold' }}>Reports & Analytics</h4>
        <p style={{ maxWidth: 400, margin: '8px auto', color: 'var(--sa-muted)' }}>
          The reports module is under construction. You will be able to generate academic, financial, and enrollment reports here soon.
        </p>
      </div>
    </div>
  );
}