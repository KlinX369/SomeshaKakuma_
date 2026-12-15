import { useState } from 'react';
import { X, Upload, User, AlertCircle, ChevronDown, RefreshCw } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const NATIONALITIES = [
  'Kenyan', 'South Sudanese', 'Sudanese', 'Ethiopian', 'Somali',
  'Ugandan', 'Congolese (DRC)', 'Burundian', 'Rwandan', 'Other',
];

const RELATIONSHIPS = ['Parent', 'Guardian', 'Sibling', 'Relative', 'Other'];

const emptyForm = () => ({
  name: '', admissionNumber: '', dateOfBirth: '', gender: '', nationality: '',
  classId: '', streamId: '', admissionDate: new Date().toISOString().slice(0, 10),
  guardianName: '', guardianPhone: '', guardianEmail: '', guardianRelationship: 'Parent',
  studentPhone: '', personalEmail: '',
  medicalCondition: '', medicalRecommendation: '',
  photoUrl: '',
});

function labelForChannel(ch) {
  switch (ch) {
    case 'guardian-sms':   return 'Guardian SMS';
    case 'student-sms':    return 'Student SMS';
    case 'student-email':  return 'Student email';
    case 'guardian-email': return 'Guardian email';
    default: return ch;
  }
}

export default function StudentCreateModal({ open, onClose, onSuccess, classes, streams }) {
  const [form, setForm] = useState(emptyForm());
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [showMedical, setShowMedical] = useState(false);
  const [result, setResult] = useState(null);
  const [resending, setResending] = useState(false);

  if (!open) return null;

  const modalStreams = streams.filter(
    (s) => (s.classId?._id || s.classId) === form.classId
  );

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true); setError('');
    try {
      const fd = new FormData();
      fd.append('context', 'PROFILE_PIC');
      fd.append('file', file);
      const res = await secureFetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed.');
      if (!data.url) throw new Error('Upload succeeded but did not return an image URL.');
      set({ photoUrl: data.url });
    } catch (err) { setError(err.message); }
    finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true); setError('');
    try {
      const res = await secureFetch('/api/sch-admin/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to enroll student.');
      setResult(data);
      onSuccess?.();
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  };

  const resendInvitation = async () => {
    if (!result?.student?.id) return;
    setResending(true);
    setError('');
    try {
      const response = await secureFetch(`/api/sch-admin/students/${result.student.id}/resend-invitation`, {
        method: 'POST',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not resend the setup link.');
      setResult((current) => ({ ...current, delivery: data.delivery }));
    } catch (requestError) {
      setError(requestError.message || 'Could not resend the setup link.');
    } finally {
      setResending(false);
    }
  };

  const closeAll = () => {
    setForm(emptyForm());
    setResult(null);
    setError('');
    setShowMedical(false);
    onClose();
  };

  // ── SUCCESS VIEW ──
  if (result) {
    const disp = result.delivery?.channels || result.dispatch || [];

    return (
      <div className="scm-backdrop">
        <style>{css}</style>
        <div className="scm-modal scm-success">
          <div className="scm-head">
            <div>
              <div className="scm-eyebrow">ENROLLMENT COMPLETE</div>
              <h2>{result.student.name} has been enrolled</h2>
            </div>
            <button type="button" className="scm-icon-btn" onClick={closeAll}><X size={18} /></button>
          </div>

          <div className="scm-success-summary">
            <div><span>Admission No.</span><b>{result.student.admissionNumber}</b></div>
            <div><span>Class</span><b>{result.student.class} {result.student.stream}</b></div>
            <div><span>Mandatory Subjects</span><b>{result.student.mandatorySubjectsAssigned}</b></div>
          </div>

          <div className="scm-cred-box">
            <div className="scm-cred-label">Student login ID</div>
            <div className="scm-cred-row"><span>Login email</span><code>{result.student.loginEmail}</code></div>
            <p className="scm-warn-text">The student sets their own password using a one-time setup link. No password is shown or sent.</p>
          </div>

          {/* NEW: per-channel delivery report (replaces the 2-line aggregate) */}
          <div className="scm-delivery">
            <div className="scm-delivery-head">Delivery report</div>
            {disp.length === 0 ? (
              <div className="scm-warn">
                <AlertCircle size={14} /> No channels available — no phone or email on file.
              </div>
            ) : (
              disp.map((d, i) => {
                const isFailed = d.ok === false || d.status === 'failed';
                const isQueued = d.status === 'queued';
                const isMocked = d.status === 'mocked' || d.mocked;
                const cls = isFailed ? 'scm-bad' : isQueued || isMocked ? 'scm-warn' : 'scm-ok';
                const label = isFailed ? 'failed' : isQueued ? 'queued for delivery' : isMocked ? 'mocked (dev — not actually sent)' : 'sent';
                return (
                  <div key={i} className={cls}>
                    <AlertCircle size={14} /> {labelForChannel(d.channel)}: <b>{label}</b>
                    {d.error && <span style={{ marginLeft: 'auto', fontSize: '9px', opacity: 0.7 }}>{d.error}</span>}
                  </div>
                );
              })
            )}
            <button type="button" className="scm-btn secondary" onClick={resendInvitation} disabled={resending}>
              <RefreshCw size={14} /> {resending ? 'Resending…' : 'Resend setup link'}
            </button>
          </div>

          {error && <div className="scm-alert" role="alert">{error}</div>}

          <div className="scm-footer">
            <button type="button" className="scm-btn primary" onClick={closeAll}>Done</button>
          </div>
        </div>
      </div>
    );
  }

  // ── FORM VIEW ──
  return (
    <div className="scm-backdrop">
      <style>{css}</style>
      <form className="scm-modal" onSubmit={submit}>
        <div className="scm-head">
          <div>
            <div className="scm-eyebrow">NEW STUDENT</div>
            <h2>Enroll Student</h2>
            <p className="scm-sub">A login ID is generated. One-time password setup links are sent to the student and guardian contacts provided.</p>
          </div>
          <button type="button" className="scm-icon-btn" onClick={closeAll}><X size={18} /></button>
        </div>

        {error && <div className="scm-alert">{error}</div>}

        <div className="scm-photo-row">
          <div className="scm-photo-box">
            {form.photoUrl ? (
              <img src={form.photoUrl} alt="" />
            ) : (
              <User size={28} color="#94a3b8" />
            )}
            <label className="scm-photo-btn">
              <Upload size={12} /> {uploading ? 'Uploading…' : form.photoUrl ? 'Change' : 'Add photo'}
              <input type="file" accept="image/*" onChange={handlePhoto} hidden />
            </label>
          </div>
          <div className="scm-identity">
            <label className="scm-field">
              <span>Full Name *</span>
              <input required value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Jane Wanjiku Doe" />
            </label>
            <label className="scm-field">
              <span>Admission Number *</span>
              <input required value={form.admissionNumber} onChange={(e) => set({ admissionNumber: e.target.value })} placeholder="e.g. 2024-001" />
            </label>
          </div>
        </div>

        <div className="scm-grid-2">
          <label className="scm-field"><span>Date of Birth</span><input type="date" value={form.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} /></label>
          <label className="scm-field">
            <span>Gender</span>
            <select value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
              <option value="">— Select —</option>
              <option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option>
            </select>
          </label>
        </div>

        <label className="scm-field">
          <span>Nationality</span>
          <select value={form.nationality} onChange={(e) => set({ nationality: e.target.value })}>
            <option value="">— Select —</option>
            {NATIONALITIES.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>

        <div className="scm-divider">Placement</div>

        <div className="scm-grid-2">
          <label className="scm-field">
            <span>Class *</span>
            <select required value={form.classId} onChange={(e) => set({ classId: e.target.value, streamId: '' })}>
              <option value="">— Select Class —</option>
              {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </label>
          <label className="scm-field">
            <span>Stream *</span>
            <select required value={form.streamId} onChange={(e) => set({ streamId: e.target.value })} disabled={!form.classId}>
              <option value="">{form.classId ? '— Select Stream —' : '— Pick class first —'}</option>
              {modalStreams.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </label>
        </div>

        <label className="scm-field">
          <span>Admission Date</span>
          <input type="date" value={form.admissionDate} onChange={(e) => set({ admissionDate: e.target.value })} />
        </label>

        <div className="scm-divider">Guardian Contact</div>

        <label className="scm-field">
          <span>Guardian Full Name *</span>
          <input required value={form.guardianName} onChange={(e) => set({ guardianName: e.target.value })} placeholder="e.g. John Doe" />
        </label>

        <div className="scm-grid-2">
          <label className="scm-field">
            <span>Guardian Phone *</span>
            <input required type="tel" value={form.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} placeholder="+254712345678 or 0712345678" />
          </label>
          <label className="scm-field">
            <span>Relationship</span>
            <select value={form.guardianRelationship} onChange={(e) => set({ guardianRelationship: e.target.value })}>
              {RELATIONSHIPS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
        </div>

        <label className="scm-field">
          <span>Guardian Email <small>(optional)</small></span>
          <input type="email" value={form.guardianEmail} onChange={(e) => set({ guardianEmail: e.target.value })} placeholder="guardian@example.com" />
        </label>

        <div className="scm-divider">Student Contact <small>(optional)</small></div>

        <div className="scm-grid-2">
          <label className="scm-field">
            <span>Student Phone</span>
            <input type="tel" value={form.studentPhone} onChange={(e) => set({ studentPhone: e.target.value })} placeholder="Optional" />
          </label>
          <label className="scm-field">
            <span>Personal Email</span>
            <input type="email" value={form.personalEmail} onChange={(e) => set({ personalEmail: e.target.value })} placeholder="For password resets" />
          </label>
        </div>

        <button type="button" className="scm-toggle" onClick={() => setShowMedical((v) => !v)}>
          <ChevronDown size={14} style={{ transform: showMedical ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          Medical / Special Needs {showMedical ? '(hide)' : '(optional)'}
        </button>

        {showMedical && (
          <>
            <label className="scm-field">
              <span>Special Condition</span>
              <input value={form.medicalCondition} onChange={(e) => set({ medicalCondition: e.target.value })} placeholder="e.g. Asthma, wheelchair user, hearing impairment" />
            </label>
            <label className="scm-field">
              <span>Medical Recommendation</span>
              <textarea
                rows={3}
                value={form.medicalRecommendation}
                onChange={(e) => set({ medicalRecommendation: e.target.value })}
                placeholder="e.g. Seated near window, inhaler kept at office"
              />
            </label>
          </>
        )}

        <p className="scm-note">
          <AlertCircle size={13} /> The login email is auto-generated from the student's name and admission number. Password setup links expire after 48 hours; no temporary password is created, displayed, or emailed.
        </p>

        <div className="scm-footer">
          <button type="button" className="scm-btn secondary" onClick={closeAll}>Cancel</button>
          <button type="submit" className="scm-btn primary" disabled={submitting || uploading}>
            {submitting ? 'Enrolling…' : 'Enroll Student'}
          </button>
        </div>
      </form>
    </div>
  );
}

const css = `
.scm-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.5);backdrop-filter:blur(4px);display:grid;place-items:center;z-index:200;padding:18px;overflow-y:auto}
.scm-modal{width:100%;max-width:620px;background:#fff;border-radius:18px;padding:26px;display:grid;gap:14px;max-height:calc(100vh - 36px);overflow-y:auto;font-family:Inter,system-ui,sans-serif;color:#0f172a}
.scm-success{max-width:520px}
.scm-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.scm-eyebrow{font-size:10px;font-weight:900;letter-spacing:.14em;color:#2563eb;margin-bottom:4px}
.scm-head h2{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em;color:#0f172a}
.scm-sub{margin:4px 0 0;font-size:12px;color:#64748b}
.scm-icon-btn{background:transparent;border:1px solid #cbd5e1;color:#1e293b;width:34px;height:34px;border-radius:9px;cursor:pointer;display:grid;place-items:center}
.scm-alert{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:10px;padding:10px 12px;font-size:12px}
.scm-photo-row{display:grid;grid-template-columns:100px 1fr;gap:14px;align-items:start}
.scm-photo-box{width:100px;height:100px;border:2px dashed #cbd5e1;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:#f8fafc;overflow:hidden;position:relative}
.scm-photo-box img{width:100%;height:100%;object-fit:cover}
.scm-photo-btn{font-size:10px;font-weight:800;color:#2563eb;cursor:pointer;display:flex;align-items:center;gap:4px;background:rgba(255,255,255,.9);padding:3px 7px;border-radius:6px;border:1px solid #cbd5e1;position:absolute;bottom:4px}
.scm-identity{display:grid;gap:10px}
.scm-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.scm-field{display:grid;gap:5px}
.scm-field > span{font-size:11px;font-weight:800;color:#334155;text-transform:uppercase;letter-spacing:.05em}
.scm-field > span small{text-transform:none;color:#94a3b8;font-weight:600}
.scm-field input,.scm-field select,.scm-field textarea{width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font-size:12px;outline:none;font-family:inherit}
.scm-field input:focus,.scm-field select:focus,.scm-field textarea:focus{border-color:#2563eb}
.scm-field textarea{resize:vertical;min-height:64px}
.scm-divider{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#64748b;padding:4px 0;border-top:1px solid #e2e8f0;margin-top:4px;padding-top:14px}
.scm-divider small{font-size:9px;color:#94a3b8;text-transform:none;font-weight:600;margin-left:4px}
.scm-toggle{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:800;color:#2563eb;background:transparent;border:0;cursor:pointer;padding:6px 0;text-align:left;width:fit-content}
.scm-note{font-size:11px;color:#475569;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:9px;padding:10px;display:flex;gap:6px;align-items:flex-start;line-height:1.5}
.scm-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.scm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:10px 16px;border-radius:9px;font-size:12px;font-weight:800;cursor:pointer;border:0}
.scm-btn.primary{background:#2563eb;color:#fff}
.scm-btn.primary:disabled{opacity:.6;cursor:not-allowed}
.scm-btn.secondary{background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1}
.scm-success-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:11px;padding:12px}
.scm-success-summary div{text-align:center}
.scm-success-summary span{display:block;font-size:9px;font-weight:800;color:#166534;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px}
.scm-success-summary b{font-size:14px;color:#0f172a}
.scm-cred-box{background:#0f172a;border-radius:12px;padding:14px;color:#f8fafc;display:grid;gap:8px}
.scm-cred-label{font-size:10px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:.08em}
.scm-cred-row{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#1e293b;padding:9px 11px;border-radius:8px;font-size:11px}
.scm-cred-row span{color:#94a3b8;font-weight:700;text-transform:uppercase;font-size:9px;letter-spacing:.06em}
.scm-cred-row code{font-family:'JetBrains Mono',monospace;color:#34d399;font-size:12px;word-break:break-all;text-align:right}
.scm-copy-btn{margin-top:4px;background:#2563eb;color:#fff;border:0;padding:9px 12px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:6px;justify-self:start}
.scm-delivery{display:grid;gap:6px}
.scm-delivery-head{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#64748b;margin-bottom:2px}
.scm-delivery > div:not(.scm-delivery-head){display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:8px;font-size:11px;font-weight:700}
.scm-ok{background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0}
.scm-warn{background:#fffbeb;color:#92400e;border:1px solid #fde68a}
.scm-bad{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}
.scm-warn-text{font-size:11px;color:#475569;line-height:1.55}
@media(max-width:560px){
  .scm-photo-row{grid-template-columns:1fr}
  .scm-grid-2{grid-template-columns:1fr}
  .scm-success-summary{grid-template-columns:1fr}
  .scm-modal{padding:18px}
}
`;