import { useState, useEffect, useRef } from 'react';
import { Save, Upload, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

export default function TemplatesTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  const [form, setForm] = useState({
    branding: {
      logoUrl: '',
      stampUrl: '',
      stampPosition: 'Bottom centre',
      stampSize: 82,
      bandColour: '#7e57c2',
      accentColour: '#1b5e20',
      showStudentPhoto: true,
      showPerformanceCharts: true,
      showQrVerification: true,
      stampElectronically: true,
    },
    header: {
      documentTitle: 'Academic Report Form',
      phone: '',
      email: '',
      addressLine: '',
      motto: 'Win. Just win and win.',
      closingDate: '',
      openingDate: '',
    },
    remarks: {
      principalName: '',
      classTeacherName: '',
      principalRemark: '',
      classTeacherRemark: '',
    },
  });

  const [uploadingField, setUploadingField] = useState(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await secureFetch('/api/sch-admin/templates/report-card');
        if (!res.ok) throw new Error('Failed to load template.');
        const data = await res.json();
        
        // Format dates for input type="date"
        const formattedData = { ...data };
        if (formattedData.header?.closingDate) {
          formattedData.header.closingDate = new Date(formattedData.header.closingDate).toISOString().split('T')[0];
        }
        if (formattedData.header?.openingDate) {
          formattedData.header.openingDate = new Date(formattedData.header.openingDate).toISOString().split('T')[0];
        }
        
        setForm(formattedData);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleChange = (section, field, value) => {
    setForm(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value
      }
    }));
  };

  const handleUpload = async (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('context', 'REPORT_TEMPLATE');
      const res = await secureFetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed.');
      
      handleChange('branding', field, data.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await secureFetch('/api/sch-admin/templates/report-card', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save template.');
      
      setSuccess('Template saved successfully.');
      setTimeout(() => setSuccess(''), 3000);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="tpl-wrapper"><div className="tpl-empty">Loading template…</div></div>;

  return (
    <div className="tpl-wrapper">
      <style>{css}</style>

      <div className="tpl-header-bar">
        <div>
          <h2 className="tpl-page-title">Report template</h2>
          <p className="tpl-page-sub">Everything here is printed on report cards, transcripts and certificates.</p>
        </div>
        <button className="tpl-btn-primary" onClick={handleSave} disabled={saving}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save template'}
        </button>
      </div>

      {error && <div className="tpl-alert error"><AlertCircle size={16} /> {error}</div>}
      {success && <div className="tpl-alert success"><CheckCircle2 size={16} /> {success}</div>}

      <div className="tpl-grid">
        
        {/* CARD 1: Branding */}
        <div className="tpl-card">
          <h3 className="tpl-card-title">Branding</h3>
          
          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>School crest / logo</label>
              <div className="tpl-upload-area">
                {form.branding.logoUrl ? (
                  <img src={form.branding.logoUrl} alt="Logo" className="tpl-preview-img" />
                ) : (
                  <div className="tpl-placeholder-img" />
                )}
                <div className="tpl-upload-actions">
                  <label className="tpl-file-label">
                    <Upload size={12} /> {uploadingField === 'logoUrl' ? 'Uploading…' : form.branding.logoUrl ? 'Change File' : 'Choose File'}
                    <input type="file" accept="image/*" onChange={(e) => handleUpload(e, 'logoUrl')} hidden disabled={uploadingField !== null} />
                  </label>
                  {form.branding.logoUrl && (
                    <button className="tpl-text-btn" onClick={() => handleChange('branding', 'logoUrl', '')}>Remove</button>
                  )}
                </div>
              </div>
            </div>

            <div className="tpl-form-group">
              <label>Official stamp</label>
              <div className="tpl-upload-area">
                {form.branding.stampUrl ? (
                  <img src={form.branding.stampUrl} alt="Stamp" className="tpl-preview-img" />
                ) : (
                  <div className="tpl-placeholder-img" />
                )}
                <div className="tpl-upload-actions">
                  <label className="tpl-file-label">
                    <Upload size={12} /> {uploadingField === 'stampUrl' ? 'Uploading…' : form.branding.stampUrl ? 'Change File' : 'Choose File'}
                    <input type="file" accept="image/*" onChange={(e) => handleUpload(e, 'stampUrl')} hidden disabled={uploadingField !== null} />
                  </label>
                  {form.branding.stampUrl && (
                    <button className="tpl-text-btn" onClick={() => handleChange('branding', 'stampUrl', '')}>Remove</button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Stamp position</label>
              <select value={form.branding.stampPosition} onChange={(e) => handleChange('branding', 'stampPosition', e.target.value)}>
                <option>Bottom centre</option>
                <option>Bottom right</option>
                <option>Bottom left</option>
              </select>
            </div>
            <div className="tpl-form-group">
              <label>Stamp size ({form.branding.stampSize}px)</label>
              <input type="range" min="40" max="150" value={form.branding.stampSize} onChange={(e) => handleChange('branding', 'stampSize', Number(e.target.value))} className="tpl-slider" />
            </div>
          </div>

          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Band colour</label>
              <div className="tpl-color-wrap">
                <input type="color" value={form.branding.bandColour} onChange={(e) => handleChange('branding', 'bandColour', e.target.value)} />
                <span className="tpl-color-swatch" style={{ background: form.branding.bandColour }} />
              </div>
            </div>
            <div className="tpl-form-group">
              <label>Accent colour</label>
              <div className="tpl-color-wrap">
                <input type="color" value={form.branding.accentColour} onChange={(e) => handleChange('branding', 'accentColour', e.target.value)} />
                <span className="tpl-color-swatch" style={{ background: form.branding.accentColour }} />
              </div>
            </div>
          </div>

          <div className="tpl-toggles-grid">
            <Toggle label="Show student photo" checked={form.branding.showStudentPhoto} onChange={(v) => handleChange('branding', 'showStudentPhoto', v)} />
            <Toggle label="Show performance charts" checked={form.branding.showPerformanceCharts} onChange={(v) => handleChange('branding', 'showPerformanceCharts', v)} />
            <Toggle label="Show QR verification" checked={form.branding.showQrVerification} onChange={(v) => handleChange('branding', 'showQrVerification', v)} />
            <Toggle label="Stamp documents electronically" checked={form.branding.stampElectronically} onChange={(v) => handleChange('branding', 'stampElectronically', v)} />
          </div>
        </div>

        {/* CARD 2: Header & contacts */}
        <div className="tpl-card">
          <h3 className="tpl-card-title">Header & contacts</h3>
          
          <div className="tpl-form-group">
            <label>Document title</label>
            <input type="text" value={form.header.documentTitle} onChange={(e) => handleChange('header', 'documentTitle', e.target.value)} />
          </div>

          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Phone</label>
              <input type="text" value={form.header.phone} onChange={(e) => handleChange('header', 'phone', e.target.value)} />
            </div>
            <div className="tpl-form-group">
              <label>Email</label>
              <input type="email" value={form.header.email} onChange={(e) => handleChange('header', 'email', e.target.value)} />
            </div>
          </div>

          <div className="tpl-form-group">
            <label>Address line</label>
            <input type="text" value={form.header.addressLine} onChange={(e) => handleChange('header', 'addressLine', e.target.value)} />
          </div>

          <div className="tpl-form-group">
            <label>Motto</label>
            <input type="text" value={form.header.motto} onChange={(e) => handleChange('header', 'motto', e.target.value)} />
          </div>

          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Closing date</label>
              <input type="date" value={form.header.closingDate || ''} onChange={(e) => handleChange('header', 'closingDate', e.target.value)} />
            </div>
            <div className="tpl-form-group">
              <label>Opening date</label>
              <input type="date" value={form.header.openingDate || ''} onChange={(e) => handleChange('header', 'openingDate', e.target.value)} />
            </div>
          </div>
        </div>

        {/* CARD 3: Remarks & signatures */}
        <div className="tpl-card" style={{ gridColumn: '1 / -1' }}>
          <h3 className="tpl-card-title">Remarks & signatures</h3>
          
          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Principal name</label>
              <input type="text" value={form.remarks.principalName} onChange={(e) => handleChange('remarks', 'principalName', e.target.value)} />
            </div>
            <div className="tpl-form-group">
              <label>Class teacher name</label>
              <input type="text" value={form.remarks.classTeacherName} onChange={(e) => handleChange('remarks', 'classTeacherName', e.target.value)} />
            </div>
          </div>

          <div className="tpl-row-2">
            <div className="tpl-form-group">
              <label>Principal remark</label>
              <textarea rows={3} value={form.remarks.principalRemark} onChange={(e) => handleChange('remarks', 'principalRemark', e.target.value)} />
            </div>
            <div className="tpl-form-group">
              <label>Class teacher remark</label>
              <textarea rows={3} value={form.remarks.classTeacherRemark} onChange={(e) => handleChange('remarks', 'classTeacherRemark', e.target.value)} />
            </div>
          </div>
        </div>
      </div>
      
      <div className="tpl-footer-note">
        <AlertCircle size={14} /> Crest and stamp images are stored with your school record and applied to every issued document.
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <div className="tpl-toggle-row" onClick={() => onChange(!checked)}>
      <span className="tpl-toggle-label">{label}</span>
      <div className={`tpl-switch ${checked ? 'on' : ''}`}>
        <div className="tpl-switch-knob" />
      </div>
    </div>
  );
}

const css = `
.tpl-wrapper { font-family: 'Inter', system-ui, sans-serif; color: #0f172a; padding-bottom: 40px; }
.tpl-header-bar { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
.tpl-page-title { font-size: 24px; font-weight: 700; margin: 0 0 6px 0; }
.tpl-page-sub { font-size: 13px; color: #64748b; margin: 0; }

.tpl-btn-primary { 
  display: inline-flex; align-items: center; gap: 8px; background: #16a34a; color: #fff; 
  border: none; padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.2s;
}
.tpl-btn-primary:hover { background: #15803d; }
.tpl-btn-primary:disabled { opacity: 0.7; cursor: not-allowed; }

.tpl-alert { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-radius: 8px; font-size: 13px; margin-bottom: 20px; }
.tpl-alert.error { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
.tpl-alert.success { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }

.tpl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
.tpl-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; }
.tpl-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }

.tpl-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
.tpl-form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
.tpl-form-group:last-child { margin-bottom: 0; }
.tpl-form-group label { font-size: 12px; font-weight: 600; color: #475569; }

.tpl-form-group input[type="text"],
.tpl-form-group input[type="email"],
.tpl-form-group input[type="date"],
.tpl-form-group select,
.tpl-form-group textarea {
  width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff;
  font-size: 13px; color: #0f172a; font-family: inherit; outline: none; transition: border-color 0.2s;
}
.tpl-form-group input:focus, .tpl-form-group select:focus, .tpl-form-group textarea:focus { border-color: #3b82f6; }
.tpl-form-group textarea { resize: vertical; }

.tpl-upload-area { display: flex; flex-direction: column; gap: 8px; }
.tpl-placeholder-img { width: 60px; height: 60px; border-radius: 8px; background: #f1f5f9; border: 1px dashed #cbd5e1; }
.tpl-preview-img { width: 60px; height: 60px; border-radius: 8px; object-fit: contain; background: #f8fafc; border: 1px solid #e2e8f0; }
.tpl-upload-actions { display: flex; align-items: center; gap: 12px; }
.tpl-file-label { 
  display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; 
  color: #334155; background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; 
  border-radius: 6px; cursor: pointer; transition: background 0.2s;
}
.tpl-file-label:hover { background: #f1f5f9; }
.tpl-text-btn { background: none; border: none; font-size: 11px; font-weight: 600; color: #ef4444; cursor: pointer; padding: 0; }
.tpl-text-btn:hover { text-decoration: underline; }

.tpl-color-wrap { display: flex; align-items: center; gap: 10px; padding: 6px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; }
.tpl-color-wrap input[type="color"] { -webkit-appearance: none; border: none; width: 32px; height: 32px; padding: 0; cursor: pointer; border-radius: 4px; }
.tpl-color-wrap input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
.tpl-color-wrap input[type="color"]::-webkit-color-swatch { border: none; border-radius: 4px; }
.tpl-color-swatch { flex: 1; height: 24px; border-radius: 4px; }

.tpl-slider { width: 100%; margin-top: 12px; accent-color: #3b82f6; }

.tpl-toggles-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px; }
.tpl-toggle-row { display: flex; justify-content: space-between; align-items: center; padding: 12px; border: 1px solid #e2e8f0; border-radius: 8px; cursor: pointer; background: #fff; }
.tpl-toggle-label { font-size: 12px; font-weight: 500; color: #334155; }

.tpl-switch { width: 36px; height: 20px; border-radius: 999px; background: #e2e8f0; position: relative; transition: background 0.2s; flex-shrink: 0; }
.tpl-switch.on { background: #16a34a; }
.tpl-switch-knob { width: 16px; height: 16px; border-radius: 50%; background: #fff; position: absolute; top: 2px; left: 2px; transition: transform 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.1); }
.tpl-switch.on .tpl-switch-knob { transform: translateX(16px); }

.tpl-footer-note { margin-top: 24px; font-size: 11px; color: #64748b; display: flex; align-items: center; gap: 6px; }

@media (max-width: 900px) {
  .tpl-grid { grid-template-columns: 1fr; }
  .tpl-row-2 { grid-template-columns: 1fr; }
  .tpl-toggles-grid { grid-template-columns: 1fr; }
}
html.dark-theme .tpl-wrapper { color: #f8fafc; }
html.dark-theme .tpl-card { background: #1e293b; border-color: #334155; }
html.dark-theme .tpl-card-title { color: #f8fafc; }
html.dark-theme .tpl-form-group label { color: #cbd5e1; }
html.dark-theme .tpl-form-group input, html.dark-theme .tpl-form-group select, html.dark-theme .tpl-form-group textarea { background: #0f172a; border-color: #334155; color: #f8fafc; }
html.dark-theme .tpl-file-label { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .tpl-toggle-row { background: #1e293b; border-color: #334155; }
html.dark-theme .tpl-toggle-label { color: #cbd5e1; }
html.dark-theme .tpl-switch { background: #334155; }
html.dark-theme .tpl-switch.on { background: #16a34a; }
html.dark-theme .tpl-color-wrap { background: #0f172a; border-color: #334155; }
html.dark-theme .tpl-placeholder-img { background: #0f172a; border-color: #334155; }
html.dark-theme .tpl-preview-img { background: #0f172a; border-color: #334155; }
`;