import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Save, RefreshCw } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const DEFAULT_ITEMS = () => ([
  { category: 'school-fee', label: 'Tuition',   amount: 0, mandatory: true },
  { category: 'remedial',   label: 'Remedials', amount: 0, mandatory: true },
]);

export default function FeeStructureSetup({ academicYear, onChanged }) {
  const [classes, setClasses] = useState([]);
  const [streams, setStreams] = useState([]);
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    term: 'Term 1', classId: '', streamId: '', lineItems: DEFAULT_ITEMS(),
  });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [cls, str, strc] = await Promise.all([
        secureFetch('/api/sch-admin/academics/classes').then(r => r.ok ? r.json() : []),
        secureFetch('/api/sch-admin/academics/streams').then(r => r.ok ? r.json() : []),
        secureFetch(`/api/sch-admin/finance/fee-structures?academicYear=${academicYear}`).then(r => r.ok ? r.json() : []),
      ]);
      setClasses(Array.isArray(cls) ? cls : []);
      setStreams(Array.isArray(str) ? str : []);
      setStructures(Array.isArray(strc) ? strc : []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [academicYear]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const modalStreams = streams.filter(s => String(s.classId?._id || s.classId) === String(form.classId));

  const setItem = (idx, patch) => setForm(f => ({
    ...f, lineItems: f.lineItems.map((it, i) => i === idx ? { ...it, ...patch } : it),
  }));
  const addItem = () => setForm(f => ({ ...f, lineItems: [...f.lineItems, { category: 'other', label: '', amount: 0, mandatory: true }] }));
  const removeItem = (idx) => setForm(f => ({ ...f, lineItems: f.lineItems.filter((_, i) => i !== idx) }));

  const save = async () => {
    setSaving(true); setError('');
    try {
      if (!form.classId) throw new Error('Select a class.');
      const res = await secureFetch('/api/sch-admin/finance/fee-structures', {
        method: 'POST',
        body: JSON.stringify({
          academicYear, term: form.term,
          classId: form.classId,
          streamId: form.streamId || null,
          lineItems: form.lineItems.map(i => ({ ...i, amount: Number(i.amount) || 0 })),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Save failed.');
      await load();
      onChanged?.();
      setForm({ term: form.term, classId: '', streamId: '', lineItems: DEFAULT_ITEMS() });
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  const remove = async (id) => {
    if (!window.confirm('Deactivate this fee structure?')) return;
    const res = await secureFetch(`/api/sch-admin/finance/fee-structures/${id}`, { method: 'DELETE' });
    if (res.ok) { await load(); onChanged?.(); }
  };

  const total = form.lineItems.reduce((s, i) => s + Number(i.amount || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="sa-card">
        <h3 className="sa-card-title">Set fee structure · {academicYear}</h3>

        {error && <div className="sa-alert">{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
          <div className="sa-form-group">
            <label>Term</label>
            <select value={form.term} onChange={e => setForm({ ...form, term: e.target.value })}>
              <option>Term 1</option><option>Term 2</option><option>Term 3</option>
            </select>
          </div>
          <div className="sa-form-group">
            <label>Class *</label>
            <select value={form.classId} onChange={e => setForm({ ...form, classId: e.target.value, streamId: '' })}>
              <option value="">— Select —</option>
              {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </div>
          <div className="sa-form-group">
            <label>Stream (optional)</label>
            <select value={form.streamId} onChange={e => setForm({ ...form, streamId: e.target.value })} disabled={!form.classId}>
              <option value="">Apply to all streams</option>
              {modalStreams.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </div>
        </div>

        <table className="sa-table" style={{ marginBottom: 12 }}>
          <thead>
            <tr><th>Category</th><th>Label</th><th style={{ width: 160 }}>Amount (KES)</th><th style={{ width: 60 }}></th></tr>
          </thead>
          <tbody>
            {form.lineItems.map((it, idx) => (
              <tr key={idx}>
                <td>
                  <select value={it.category} onChange={e => setItem(idx, { category: e.target.value })}
                    style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }}>
                    <option value="school-fee">School fees</option>
                    <option value="remedial">Remedial</option>
                    <option value="other">Other</option>
                  </select>
                </td>
                <td>
                  <input type="text" value={it.label} onChange={e => setItem(idx, { label: e.target.value })}
                    placeholder="e.g. Tuition"
                    style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }} />
                </td>
                <td>
                  <input type="number" min="0" value={it.amount} onChange={e => setItem(idx, { amount: e.target.value })}
                    style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }} />
                </td>
                <td>
                  <button type="button" className="sa-icon-btn" onClick={() => removeItem(idx)}><Trash2 size={14} color="#ef4444" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button type="button" className="sa-btn secondary" onClick={addItem}><Plus size={14} /> Add line item</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <b style={{ fontSize: 13 }}>Total: KES {total.toLocaleString()}</b>
            <button className="sa-btn primary" onClick={save} disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save structure'}</button>
          </div>
        </div>
      </div>

      <div className="sa-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 className="sa-card-title" style={{ margin: 0 }}>Active structures · {academicYear}</h3>
          <button className="sa-btn secondary" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh</button>
        </div>
        <div className="sa-table-wrapper">
          <table className="sa-table">
            <thead><tr><th>Class</th><th>Stream</th><th>Term</th><th>Line items</th><th>Total</th><th></th></tr></thead>
            <tbody>
              {structures.length === 0 && <tr><td colSpan="6" className="sa-empty">No active structures for {academicYear}.</td></tr>}
              {structures.map(s => (
                <tr key={s._id}>
                  <td>{s.classId?.name}</td>
                  <td>{s.streamId?.name || 'All streams'}</td>
                  <td>{s.term}</td>
                  <td>{(s.lineItems || []).map(i => `${i.label}: ${i.amount.toLocaleString()}`).join(' · ')}</td>
                  <td><b>KES {(s.totalAmount || 0).toLocaleString()}</b></td>
                  <td><button className="sa-icon-btn" onClick={() => remove(s._id)}><Trash2 size={14} color="#ef4444" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}