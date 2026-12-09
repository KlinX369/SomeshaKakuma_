import { useEffect, useState } from 'react';
import { Building2, CalendarDays, CheckCircle2, LoaderCircle, Save, ShieldCheck, Upload } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const EMPTY_SCHOOL = {
  name: '',
  code: '',
  address: '',
  phone: '',
  logo: '',
  emailDomain: '',
  settings: {
    academicYear: '',
    currentTerm: '',
    termStartDate: '',
    termEndDate: '',
    timezone: 'Africa/Nairobi',
  },
};

const timezones = ['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'UTC', 'Europe/London'];

export default function SchoolSettingsTab() {
  const [school, setSchool] = useState(EMPTY_SCHOOL);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const response = await secureFetch('/api/sch-admin/settings');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to load school settings.');
        if (active) setSchool({ ...EMPTY_SCHOOL, ...data.school, settings: { ...EMPTY_SCHOOL.settings, ...data.school?.settings } });
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load school settings.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSettings();
    return () => { active = false; };
  }, []);

  const updateSchool = (field, value) => setSchool((current) => ({ ...current, [field]: value }));
  const updateSetting = (field, value) => setSchool((current) => ({
    ...current,
    settings: { ...current.settings, [field]: value },
  }));

  const uploadLogo = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await secureFetch('/api/sch-admin/settings/logo', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to upload the school logo.');
      setSchool((current) => ({ ...current, logo: data.logo }));
      setNotice('School logo uploaded and saved.');
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to upload the school logo.');
    } finally {
      setUploadingLogo(false);
      event.target.value = '';
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch('/api/sch-admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: school.name,
          address: school.address,
          phone: school.phone,
          logo: school.logo,
          emailDomain: school.emailDomain,
          settings: school.settings,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to save school settings.');
      setSchool({ ...EMPTY_SCHOOL, ...data.school, settings: { ...EMPTY_SCHOOL.settings, ...data.school?.settings } });
      setNotice('School settings saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save school settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="school-settings">
      <style>{styles}</style>
      <header className="ss-heading">
        <div className="ss-heading-icon"><Building2 size={22} /></div>
        <div>
          <span>SCHOOL ADMINISTRATION</span>
          <h2>School settings</h2>
          <p>Manage your school profile, academic calendar, and regional preferences.</p>
        </div>
        <div className="ss-secure"><ShieldCheck size={15} /> School admin only</div>
      </header>

      {error && <div className="ss-alert error" role="alert">{error}</div>}
      {notice && <div className="ss-alert success" role="status"><CheckCircle2 size={16} />{notice}</div>}
      {loading ? (
        <div className="ss-loading"><LoaderCircle size={20} />Loading school settings…</div>
      ) : (
        <form className="ss-form" onSubmit={save}>
          <section className="ss-card">
            <header><span><Building2 size={17} /></span><div><h3>School profile</h3><p>Identity and contact information shown across school services.</p></div></header>
            <div className="ss-fields">
              <label>School name<input value={school.name} onChange={(event) => updateSchool('name', event.target.value)} maxLength={120} required /></label>
              <label>School code<input value={school.code} readOnly aria-readonly="true" /><small>School codes are permanent identifiers.</small></label>
              <label className="ss-wide">Address<textarea value={school.address} onChange={(event) => updateSchool('address', event.target.value)} maxLength={500} rows={2} /></label>
              <label>Contact phone<input value={school.phone} onChange={(event) => updateSchool('phone', event.target.value)} maxLength={40} inputMode="tel" placeholder="+254…" /></label>
              <label>Student email domain<input value={school.emailDomain} onChange={(event) => updateSchool('emailDomain', event.target.value)} maxLength={120} placeholder="school.example" /><small>Used when generating student email addresses.</small></label>
              <div className="ss-wide ss-logo-field">
                <label htmlFor="school-logo-url">School logo URL</label>
                <input id="school-logo-url" type="url" value={school.logo} onChange={(event) => updateSchool('logo', event.target.value)} maxLength={2048} placeholder="https://…" />
                <small>Use a trusted HTTPS image URL, or upload a PNG, JPEG, or WebP image up to 2 MB. Uploaded logos also work on local development.</small>
                <div className="ss-logo-actions">
                  {school.logo && <img src={school.logo} alt={`${school.name || 'School'} logo preview`} />}
                  <label className="ss-upload">
                    <Upload size={15} />{uploadingLogo ? 'Uploading…' : school.logo ? 'Replace logo' : 'Upload logo'}
                    <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={uploadLogo} disabled={uploadingLogo} />
                  </label>
                </div>
              </div>
            </div>
          </section>

          <section className="ss-card">
            <header><span><CalendarDays size={17} /></span><div><h3>Academic calendar</h3><p>Set the current school year, term, and term dates.</p></div></header>
            <div className="ss-fields">
              <label>Academic year<input value={school.settings.academicYear} onChange={(event) => updateSetting('academicYear', event.target.value)} maxLength={20} placeholder="2026 or 2026-2027" /></label>
              <label>Current term<select value={school.settings.currentTerm} onChange={(event) => updateSetting('currentTerm', event.target.value)}><option value="">Not set</option><option value="term1">Term 1</option><option value="term2">Term 2</option><option value="term3">Term 3</option></select></label>
              <label>Term start date<input type="date" value={school.settings.termStartDate} onChange={(event) => updateSetting('termStartDate', event.target.value)} /></label>
              <label>Term end date<input type="date" value={school.settings.termEndDate} onChange={(event) => updateSetting('termEndDate', event.target.value)} /></label>
              <label className="ss-wide">School timezone<select value={school.settings.timezone} onChange={(event) => updateSetting('timezone', event.target.value)}>{timezones.map((timezone) => <option key={timezone} value={timezone}>{timezone}</option>)}</select><small>Used as the school’s configured regional time preference.</small></label>
            </div>
          </section>

          <footer className="ss-actions">
            <span>Changes apply to your school profile and are saved securely.</span>
            <button type="submit" disabled={saving}><Save size={16} />{saving ? 'Saving…' : 'Save settings'}</button>
          </footer>
        </form>
      )}
    </section>
  );
}

const styles = `
  .school-settings { --ss-ink: #17233c; --ss-muted: #748198; --ss-line: #e3e9f2; --ss-surface: #fff; display: grid; gap: 18px; color: var(--ss-ink); }
  .ss-heading { display: flex; align-items: center; gap: 13px; }
  .ss-heading-icon { display: grid; flex: 0 0 44px; height: 44px; place-items: center; border-radius: 13px; background: #eaf0ff; color: #295ed8; }
  .ss-heading > div:nth-child(2) { flex: 1; }
  .ss-heading > div:nth-child(2) > span { color: #3564c7; font-size: 10px; font-weight: 850; letter-spacing: .1em; }
  .ss-heading h2 { margin: 3px 0 4px; font-size: 21px; letter-spacing: -.03em; }
  .ss-heading p { margin: 0; color: var(--ss-muted); font-size: 13px; }
  .ss-secure { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px; border: 1px solid var(--ss-line); border-radius: 999px; color: #53627a; font-size: 10px; font-weight: 750; }
  .ss-form { display: grid; gap: 14px; }
  .ss-card { display: grid; gap: 17px; padding: 20px; border: 1px solid var(--ss-line); border-radius: 15px; background: var(--ss-surface); box-shadow: 0 6px 20px rgba(28, 45, 80, .04); }
  .ss-card > header { display: flex; align-items: center; gap: 10px; }
  .ss-card > header > span { display: grid; width: 35px; height: 35px; place-items: center; border-radius: 10px; background: #eef3ff; color: #3465ca; }
  .ss-card h3 { margin: 0 0 3px; font-size: 14px; }
  .ss-card header p { margin: 0; color: var(--ss-muted); font-size: 11px; }
  .ss-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  .ss-fields label { display: grid; align-content: start; gap: 6px; color: #4b5a72; font-size: 11px; font-weight: 750; }
  .ss-fields input, .ss-fields select, .ss-fields textarea { width: 100%; min-height: 40px; padding: 9px 10px; border: 1px solid #dfe5ee; border-radius: 9px; background: #fbfcfe; color: #263650; font: inherit; font-size: 12px; }
  .ss-fields textarea { resize: vertical; }
  .ss-fields input:read-only { color: #7b879a; background: #f3f5f8; cursor: not-allowed; }
  .ss-fields small { color: var(--ss-muted); font-size: 10px; font-weight: 450; line-height: 1.4; }
  .ss-logo-field { display: grid; align-content: start; gap: 6px; color: #4b5a72; font-size: 11px; font-weight: 750; }
  .ss-logo-actions { display: flex; align-items: center; gap: 12px; }
  .ss-logo-actions img { width: 58px; height: 58px; object-fit: contain; border: 1px solid var(--ss-line); border-radius: 10px; background: #fff; }
  .ss-upload { display: inline-flex; align-items: center; gap: 7px; padding: 9px 12px; border: 1px solid #dfe5ee; border-radius: 9px; color: #315dca; cursor: pointer; }
  .ss-upload input { display: none; }
  .ss-wide { grid-column: 1 / -1; }
  .ss-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .ss-actions > span { color: var(--ss-muted); font-size: 10px; }
  .ss-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 42px; padding: 9px 14px; border: 0; border-radius: 9px; background: #2563eb; color: white; font: inherit; font-size: 12px; font-weight: 750; cursor: pointer; }
  .ss-actions button:disabled { opacity: .6; cursor: wait; }
  .ss-alert { display: flex; align-items: center; gap: 7px; padding: 10px 12px; border-radius: 9px; font-size: 12px; }
  .ss-alert.error { border: 1px solid #fecaca; background: #fef2f2; color: #991b1b; }
  .ss-alert.success { border: 1px solid #bbf7d0; background: #f0fdf4; color: #166534; }
  .ss-loading { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 260px; color: var(--ss-muted); font-size: 12px; }
  html.dark-theme .school-settings { --ss-ink: #f1f5f9; --ss-muted: #9aa8bb; --ss-line: #334155; --ss-surface: #172033; }
  html.dark-theme .ss-secure { color: #cbd5e1; }
  html.dark-theme .ss-card > header > span { background: #1e3158; color: #bfceff; }
  html.dark-theme .ss-fields label { color: #cbd5e1; }
  html.dark-theme .ss-logo-field { color: #cbd5e1; }
  html.dark-theme .ss-fields input, html.dark-theme .ss-fields select, html.dark-theme .ss-fields textarea { border-color: #475569; background: #111827; color: #e2e8f0; }
  html.dark-theme .ss-fields input:read-only { background: #1e293b; }
  @media (max-width: 650px) {
    .ss-heading { align-items: flex-start; flex-wrap: wrap; }
    .ss-secure { margin-left: 57px; }
    .ss-fields { grid-template-columns: minmax(0, 1fr); }
    .ss-wide { grid-column: auto; }
    .ss-actions { align-items: stretch; flex-direction: column; }
    .ss-actions button { width: 100%; }
  }
`;
