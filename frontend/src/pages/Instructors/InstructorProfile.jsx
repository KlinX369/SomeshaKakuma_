import { useEffect, useState } from 'react';
import {
  User, Mail, Users as UsersIcon, ShieldCheck, AlertCircle,
  RefreshCw, ArrowLeft, X, BookOpen, GraduationCap, Building2, CheckCircle2, Clock3,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const formatDate = (v) => {
  if (!v) return '—';
  try {
    return new Date(v).toLocaleDateString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
    });
  } catch { return '—'; }
};

const formatDuration = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds || 0)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
};

const initials = (name) =>
  (name || 'I').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export default function InstructorProfile({ instructorId, onBack, onClose }) {
  const [profileResult, setProfileResult] = useState({ requestKey: '', profile: null, error: '', loading: true });
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = JSON.stringify([instructorId || '', reloadKey]);
  const isCurrentResult = profileResult.requestKey === requestKey;
  const profile = isCurrentResult ? profileResult.profile : null;
  const loading = Boolean(instructorId) && (!isCurrentResult || profileResult.loading);
  const error = isCurrentResult ? profileResult.error : '';

  useEffect(() => {
    if (!instructorId) return;
    let mounted = true;
    (async () => {
      try {
        const res = await secureFetch(`/api/sch-admin/instructors/${instructorId}/profile`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Unable to load profile.');
        if (mounted) {
          setProfileResult({
            requestKey,
            profile: data.instructor || null,
            error: '',
            loading: false,
          });
        }
      } catch (err) {
        if (mounted) {
          setProfileResult({
            requestKey,
            profile: null,
            error: err.message || 'Unable to load profile.',
            loading: false,
          });
        }
      }
    })();
    return () => { mounted = false; };
  }, [instructorId, reloadKey, requestKey]);

  const name = profile?.name || 'Instructor';
  const avatar = profile?.photoUrl || profile?.avatar || '';

  const handleClose = () => {
    if (onClose) onClose();
    else if (onBack) onBack();
  };

  return (
    <div className="ip-shell">
      <style>{css}</style>

      <div className="ip-header">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          {(onBack || onClose) && (
            <button className="ip-back" onClick={handleClose} title="Close">
              {onBack ? <ArrowLeft size={16} /> : <X size={16} />}
            </button>
          )}
          <div>
            <div className="ip-eyebrow">INSTRUCTOR PROFILE (ADMIN VIEW)</div>
            <h2>{name}</h2>
            <p>You are viewing this instructor's full profile and teaching assignments.</p>
          </div>
        </div>
        <button
          type="button"
          className="ip-refresh"
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'ip-spin' : ''} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && !loading && (
        <div className="ip-error"><AlertCircle size={16} /> {error}</div>
      )}

      {loading && !profile && (
        <div className="ip-loading"><div className="ip-spinner" />Loading…</div>
      )}

      {!loading && !error && profile && (
        <>
          <div className="ip-card ip-id-card">
            <div className="ip-photo">
              {avatar ? <img src={avatar} alt="" /> : <span>{initials(name)}</span>}
            </div>
            <div className="ip-id-info">
              <h3>{name}</h3>
              <div className="ip-tags">
                <span className="ip-tag primary"><User size={12} /> {profile.role}</span>
                {profile.department && (
                  <span className="ip-tag"><Building2 size={12} /> {profile.department}</span>
                )}
                {profile.isClassTeacher && profile.classTeacher && (
                  <span className="ip-tag success">
                    <CheckCircle2 size={12} /> Class Teacher: {profile.classTeacher.className} {profile.classTeacher.streamName}
                  </span>
                )}
              </div>
              {profile.email && (
                <p className="ip-id-email"><Mail size={13} /> {profile.email}</p>
              )}
            </div>
          </div>

          <div className="ip-grid">
            <IpSection title="Personal Information" icon={<User size={15} />}>
              <IpRow label="Role" value={profile.role} />
              <IpRow label="Department" value={profile.department || '—'} />
              <IpRow label="Joined" value={formatDate(profile.createdAt)} />
            </IpSection>

            <IpSection title="Platform Activity" icon={<Clock3 size={15} />}>
              <IpRow label="Total time spent" value={formatDuration(profile.totalTimeSeconds)} />
              <IpRow label="Last visit" value={formatDate(profile.lastVisitAt)} />
              <IpRow label="Last active" value={formatDate(profile.lastSeenAt)} />
              <IpRow label="Login count" value={Number(profile.loginCount || 0).toLocaleString()} />
            </IpSection>

            <IpSection title="Class Teacher" icon={<UsersIcon size={15} />}>
              {profile.isClassTeacher && profile.classTeacher ? (
                <>
                  <IpRow label="Class" value={profile.classTeacher.className} />
                  <IpRow label="Stream" value={profile.classTeacher.streamName} />
                  <IpRow label="Capabilities" value="Daily attendance marking" />
                </>
              ) : (
                <p className="ip-empty">Not assigned as a class teacher.</p>
              )}
            </IpSection>
          </div>

          <IpSection title={`Teaching Assignments (${profile.teachings?.length || 0})`} icon={<BookOpen size={15} />}>
            {profile.teachings && profile.teachings.length > 0 ? (
              <div className="ip-teachings">
                {profile.teachings.map((t) => (
                  <div className="ip-teaching-item" key={t.classSubjectId}>
                    <div className="ip-teaching-main">
                      <GraduationCap size={14} />
                      <b>{t.className || '—'} {t.streamName || ''}</b>
                    </div>
                    <div className="ip-teaching-subject">
                      <span className="ip-teaching-name">{t.subjectName}</span>
                      {t.subjectCode && <span className="ip-teaching-code">{t.subjectCode}</span>}
                      {t.isMandatory && <span className="ip-teaching-badge">Mandatory</span>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="ip-empty">No teaching assignments yet.</p>
            )}
          </IpSection>

          <div className="ip-footer">
            <ShieldCheck size={14} />
            <span>
              This data is read-only here. Use the <b>Edit</b> action from the User Management list
              to update the instructor's details, class teacher role, or teaching assignments.
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function IpSection({ title, icon, children }) {
  return (
    <div className="ip-section">
      <div className="ip-section-head">{icon}<h4>{title}</h4></div>
      <div className="ip-section-body">{children}</div>
    </div>
  );
}

function IpRow({ label, value }) {
  return (
    <div className="ip-row">
      <span className="ip-row-label">{label}</span>
      <span className="ip-row-value">{value}</span>
    </div>
  );
}

const css = `
.ip-shell { padding: 18px; border-top: 1px solid #e2e8f0; }
.ip-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.ip-eyebrow { font-size: 10px; font-weight: 900; letter-spacing: .14em; color: #2563eb; margin-bottom: 4px; }
.ip-header h2 { margin: 0; font-size: 20px; color: #0f172a; }
.ip-header p { margin: 4px 0 0; font-size: 12px; color: #64748b; max-width: 560px; line-height: 1.55; }
.ip-back { width: 34px; height: 34px; border: 1px solid #dbe3ec; background: #fff; color: #334155; border-radius: 9px; cursor: pointer; display: grid; place-items: center; flex-shrink: 0; }
.ip-refresh { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: 1px solid #dbe3ec; background: #fff; border-radius: 9px; font-size: 11px; font-weight: 800; color: #334155; cursor: pointer; }
.ip-refresh:disabled { opacity: .6; cursor: not-allowed; }
.ip-spin { animation: ip-spin .8s linear infinite; }
@keyframes ip-spin { to { transform: rotate(360deg); } }
.ip-error { display: flex; align-items: center; gap: 8px; padding: 12px; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 10px; font-size: 12px; margin-bottom: 16px; }
.ip-loading { display: grid; place-items: center; gap: 10px; padding: 60px 20px; color: #64748b; font-size: 12px; }
.ip-spinner { width: 30px; height: 30px; border: 3px solid #e2e8f0; border-top-color: #2563eb; border-radius: 50%; animation: ip-spin .8s linear infinite; }
.ip-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; margin-bottom: 14px; }
.ip-id-card { display: grid; grid-template-columns: 88px 1fr; gap: 18px; align-items: center; }
.ip-photo { width: 88px; height: 88px; border-radius: 16px; background: #eef2ff; color: #4338ca; display: grid; place-items: center; font-weight: 900; font-size: 26px; overflow: hidden; }
.ip-photo img { width: 100%; height: 100%; object-fit: cover; }
.ip-id-info h3 { margin: 0 0 8px; font-size: 18px; color: #0f172a; }
.ip-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.ip-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 800; padding: 4px 8px; background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0; border-radius: 999px; }
.ip-tag.primary { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
.ip-tag.success { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.ip-id-email { margin: 0; display: flex; align-items: center; gap: 5px; color: #475569; font-size: 11px; word-break: break-all; }
.ip-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
.ip-section { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; margin-bottom: 14px; }
.ip-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: #334155; }
.ip-section-head h4 { margin: 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
.ip-section-body { display: grid; gap: 8px; }
.ip-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 12px; }
.ip-row:last-child { border-bottom: 0; }
.ip-row-label { color: #64748b; font-weight: 600; }
.ip-row-value { color: #0f172a; font-weight: 700; text-align: right; word-break: break-word; }
.ip-empty { margin: 0; font-size: 12px; color: #94a3b8; font-style: italic; }
.ip-teachings { display: grid; gap: 6px; }
.ip-teaching-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; font-size: 12px; flex-wrap: wrap; }
.ip-teaching-main { display: flex; align-items: center; gap: 6px; font-weight: 700; color: #0f172a; }
.ip-teaching-subject { display: flex; align-items: center; gap: 6px; }
.ip-teaching-name { font-weight: 600; color: #1e293b; }
.ip-teaching-code { font-size: 10px; font-weight: 800; color: #64748b; background: #e2e8f0; padding: 2px 7px; border-radius: 999px; letter-spacing: .04em; }
.ip-teaching-badge { font-size: 9px; font-weight: 800; padding: 3px 8px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; text-transform: uppercase; }
.ip-footer { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; color: #475569; font-size: 10px; line-height: 1.5; }

html.dark-theme .ip-shell { border-top-color: #334155; }
html.dark-theme .ip-card, html.dark-theme .ip-section { background: #1e293b; border-color: #334155; }
html.dark-theme .ip-header h2, html.dark-theme .ip-id-info h3, html.dark-theme .ip-row-value, html.dark-theme .ip-teaching-main { color: #f8fafc; }
html.dark-theme .ip-header p, html.dark-theme .ip-row-label, html.dark-theme .ip-id-email, html.dark-theme .ip-footer { color: #94a3b8; }
html.dark-theme .ip-photo { background: #312e81; color: #a5b4fc; }
html.dark-theme .ip-tag { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .ip-tag.primary { background: #1e3a8a; border-color: #1d4ed8; color: #93c5fd; }
html.dark-theme .ip-tag.success { background: #064e3b; border-color: #047857; color: #34d399; }
html.dark-theme .ip-row { border-bottom-color: #334155; }
html.dark-theme .ip-footer { background: #0f172a; border-color: #334155; }
html.dark-theme .ip-refresh { background: #1e293b; border-color: #334155; color: #cbd5e1; }
html.dark-theme .ip-back { background: #1e293b; border-color: #334155; color: #cbd5e1; }
html.dark-theme .ip-error { background: #7f1d1d; color: #fecaca; border-color: #991b1b; }
html.dark-theme .ip-teaching-item { background: #0f172a; border-color: #334155; }
html.dark-theme .ip-teaching-name { color: #cbd5e1; }
html.dark-theme .ip-teaching-code { background: #334155; color: #cbd5e1; }
@media(max-width: 640px) {
  .ip-grid { grid-template-columns: 1fr; }
  .ip-id-card { grid-template-columns: 1fr; text-align: center; }
  .ip-photo { margin: 0 auto; }
  .ip-tags { justify-content: center; }
  .ip-id-email { justify-content: center; }
  .ip-row { grid-template-columns: 1fr; }
  .ip-row-value { text-align: left; }
}
`;