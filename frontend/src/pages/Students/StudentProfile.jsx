import { useEffect, useState } from 'react';
import {
  User, Mail, Phone, Calendar, MapPin, Users,
  ShieldCheck, AlertCircle, Heart, School as SchoolIcon, Clock3,
  IdCard, RefreshCw, GraduationCap, BookOpen, ArrowLeft, X,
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
  (name || 'S').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export default function StudentProfile({ studentId, user: fallbackUser, onBack, onClose }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const isAdminView = Boolean(studentId);
  const endpoint = isAdminView
    ? `/api/sch-admin/students/${studentId}/profile`
    : '/api/student/profile';

  useEffect(() => {
    let mounted = true;
    void (async () => {
      await Promise.resolve();
      if (!mounted) return;
      setLoading(true);
      setError('');
      try {
        const res = await secureFetch(endpoint);
        const data = await res.json().catch(() => ({}));
        if (!mounted) return;
        if (!res.ok) throw new Error(data.message || 'Unable to load profile.');
        setProfile(data.student || null);
      } catch (err) {
        if (mounted) setError(err.message || 'Unable to load profile.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [endpoint, reloadKey]);

  const name = profile?.name || fallbackUser?.name || 'Student';
  const avatar = profile?.photoUrl || '';

  const handleClose = () => {
    if (onClose) onClose();
    else if (onBack) onBack();
  };

  return (
    <div className="sp-shell">
      <style>{css}</style>

      <div className="sp-header">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          {(onBack || onClose) && (
            <button className="sp-back" onClick={handleClose} title="Close">
              {onBack ? <ArrowLeft size={16} /> : <X size={16} />}
            </button>
          )}
          <div>
            <div className="sp-eyebrow">{isAdminView ? 'STUDENT PROFILE (ADMIN VIEW)' : 'STUDENT PROFILE'}</div>
            <h2>{isAdminView ? name : 'My information'}</h2>
            <p>
              {isAdminView
                ? 'You are viewing this student\'s profile as a school administrator.'
                : 'Your profile is fetched securely via your active session. Only you and your school administrator can view this data.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="sp-refresh"
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'sp-spin' : ''} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && !loading && (
        <div className="sp-error">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading && !profile && (
        <div className="sp-loading">
          <div className="sp-spinner" />
          Loading profile…
        </div>
      )}

      {!loading && !error && profile && (
        <>
          <div className="sp-card sp-id-card">
            <div className="sp-photo">
              {avatar ? <img src={avatar} alt="" /> : <span>{initials(name)}</span>}
            </div>
            <div className="sp-id-info">
              <h3>{name}</h3>
              <div className="sp-tags">
                {profile.admissionNumber && (
                  <span className="sp-tag primary">
                    <IdCard size={12} /> {profile.admissionNumber}
                  </span>
                )}
                {profile.class && (
                  <span className="sp-tag">
                    <GraduationCap size={12} /> {profile.class}
                    {profile.stream ? ' ' + profile.stream : ''}
                  </span>
                )}
                {profile.school?.name && (
                  <span className="sp-tag">
                    <SchoolIcon size={12} /> {profile.school.name}
                  </span>
                )}
              </div>
              {profile.email && (
                <p className="sp-id-email">
                  <Mail size={13} /> {profile.email}
                </p>
              )}
            </div>
          </div>

          <div className="sp-grid">
            <SpSection title="Personal Information" icon={<User size={15} />}>
              <SpRow label="Date of Birth" value={formatDate(profile.dateOfBirth)} icon={<Calendar size={13} />} />
              <SpRow label="Gender" value={profile.gender || '—'} />
              <SpRow label="Nationality" value={profile.nationality || '—'} icon={<MapPin size={13} />} />
              <SpRow label="Admission Date" value={formatDate(profile.admissionDate)} icon={<Calendar size={13} />} />
            </SpSection>

            <SpSection title="Contact" icon={<Phone size={15} />}>
              <SpRow label="Login Email" value={profile.email || '—'} icon={<Mail size={13} />} />
              <SpRow label="Personal Email" value={profile.personalEmail || 'Not set'} icon={<Mail size={13} />} muted={!profile.personalEmail} />
              <SpRow label="Student Phone" value={profile.studentPhone || 'Not set'} icon={<Phone size={13} />} muted={!profile.studentPhone} />
            </SpSection>
          </div>

          {/* NEW: Subjects section */}
          <SpSection title="Enrolled Subjects" icon={<BookOpen size={15} />}>
            {profile.subjects && profile.subjects.length > 0 ? (
              <>
                <div className="sp-subjects-summary">
                  <span>
                    <b>{profile.subjects.filter(s => s.isMandatory).length}</b> compulsory
                  </span>
                  <span>·</span>
                  <span>
                    <b>{profile.subjects.filter(s => !s.isMandatory).length}</b> optional
                  </span>
                </div>
                <div className="sp-subjects-list">
                  {profile.subjects.map((sub, i) => (
                    <div className="sp-subject-item" key={(sub.id || i) + ''}>
                      <span className="sp-subject-name">{sub.name}</span>
                      {sub.code && <span className="sp-subject-code">{sub.code}</span>}
                      <span className={`sp-subject-badge ${sub.isMandatory ? 'mandatory' : 'optional'}`}>
                        {sub.isMandatory ? 'Mandatory' : (sub.clusterName || 'Optional')}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="sp-subjects-empty">No subjects enrolled yet.</p>
            )}
          </SpSection>

          <SpSection title="Guardian / Emergency Contact" icon={<Users size={15} />}>
            <SpRow label="Name" value={profile.guardianName || '—'} icon={<User size={13} />} />
            <SpRow label="Relationship" value={profile.guardianRelationship || '—'} />
            <SpRow label="Phone" value={profile.guardianPhone || '—'} icon={<Phone size={13} />} />
            <SpRow label="Email" value={profile.guardianEmail || 'Not set'} icon={<Mail size={13} />} muted={!profile.guardianEmail} />
          </SpSection>

          {isAdminView && (
            <SpSection title="Platform Activity" icon={<Clock3 size={15} />}>
              <SpRow label="Total time spent" value={formatDuration(profile.totalTimeSeconds)} />
              <SpRow label="Last visit" value={formatDate(profile.lastVisitAt)} />
              <SpRow label="Last active" value={formatDate(profile.lastSeenAt)} />
              <SpRow label="Login count" value={Number(profile.loginCount || 0).toLocaleString()} />
            </SpSection>
          )}

          {(profile.medicalCondition || profile.medicalRecommendation) && (
            <SpSection title="Medical / Special Needs" icon={<Heart size={15} />} accent="warn">
              {profile.medicalCondition && (
                <SpRow label="Special Condition" value={profile.medicalCondition} />
              )}
              {profile.medicalRecommendation && (
                <SpRow label="Recommendation" value={profile.medicalRecommendation} />
              )}
            </SpSection>
          )}

          <div className="sp-footer">
            <ShieldCheck size={14} />
            <span>
              {isAdminView
                ? 'This data is read-only. To correct any information, use the Edit action from the User Management list.'
                : 'This data is read-only and fetched from the server using your authenticated session. Contact your school administrator to correct any information.'}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function SpSection({ title, icon, accent, children }) {
  return (
    <div className={`sp-section ${accent === 'warn' ? 'sp-section-warn' : ''}`}>
      <div className="sp-section-head">
        {icon} <h4>{title}</h4>
      </div>
      <div className="sp-section-body">{children}</div>
    </div>
  );
}

function SpRow({ label, value, icon, muted }) {
  return (
    <div className="sp-row">
      <span className="sp-row-label">{icon} {label}</span>
      <span className={`sp-row-value ${muted ? 'sp-muted' : ''}`}>{value}</span>
    </div>
  );
}

const css = `
.sp-shell { padding: 18px; border-top: 1px solid #e2e8f0; }
.sp-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.sp-eyebrow { font-size: 10px; font-weight: 900; letter-spacing: .14em; color: #2563eb; margin-bottom: 4px; }
.sp-header h2 { margin: 0; font-size: 20px; color: #0f172a; }
.sp-header p { margin: 4px 0 0; font-size: 12px; color: #64748b; max-width: 560px; line-height: 1.55; }
.sp-back { width: 34px; height: 34px; border: 1px solid #dbe3ec; background: #fff; color: #334155; border-radius: 9px; cursor: pointer; display: grid; place-items: center; flex-shrink: 0; }
.sp-refresh { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: 1px solid #dbe3ec; background: #fff; border-radius: 9px; font-size: 11px; font-weight: 800; color: #334155; cursor: pointer; }
.sp-refresh:disabled { opacity: .6; cursor: not-allowed; }
.sp-spin { animation: sp-spin .8s linear infinite; }
@keyframes sp-spin { to { transform: rotate(360deg); } }
.sp-error { display: flex; align-items: center; gap: 8px; padding: 12px; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 10px; font-size: 12px; margin-bottom: 16px; }
.sp-loading { display: grid; place-items: center; gap: 10px; padding: 60px 20px; color: #64748b; font-size: 12px; }
.sp-spinner { width: 30px; height: 30px; border: 3px solid #e2e8f0; border-top-color: #2563eb; border-radius: 50%; animation: sp-spin .8s linear infinite; }
.sp-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; margin-bottom: 14px; }
.sp-id-card { display: grid; grid-template-columns: 88px 1fr; gap: 18px; align-items: center; }
.sp-photo { width: 88px; height: 88px; border-radius: 16px; background: #eef2ff; color: #4338ca; display: grid; place-items: center; font-weight: 900; font-size: 26px; overflow: hidden; }
.sp-photo img { width: 100%; height: 100%; object-fit: cover; }
.sp-id-info h3 { margin: 0 0 8px; font-size: 18px; color: #0f172a; }
.sp-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.sp-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 800; padding: 4px 8px; background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0; border-radius: 999px; }
.sp-tag.primary { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
.sp-id-email { margin: 0; display: flex; align-items: center; gap: 5px; color: #475569; font-size: 11px; word-break: break-all; }
.sp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
.sp-section { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; margin-bottom: 14px; }
.sp-section-warn { background: #fffbeb; border-color: #fde68a; }
.sp-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: #334155; }
.sp-section-head h4 { margin: 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
.sp-section-body { display: grid; gap: 8px; }
.sp-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 12px; }
.sp-row:last-child { border-bottom: 0; }
.sp-row-label { color: #64748b; font-weight: 600; display: flex; align-items: center; gap: 5px; }
.sp-row-value { color: #0f172a; font-weight: 700; text-align: right; word-break: break-word; }
.sp-muted { color: #94a3b8 !important; font-style: italic; font-weight: 600 !important; }
.sp-footer { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; color: #475569; font-size: 10px; line-height: 1.5; }

/* NEW: Subjects */
.sp-subjects-summary { display: flex; gap: 8px; align-items: center; font-size: 11px; color: #64748b; padding: 4px 0 10px; }
.sp-subjects-summary b { color: #0f172a; font-weight: 800; }
.sp-subjects-list { display: grid; gap: 6px; }
.sp-subject-item { display: flex; align-items: center; gap: 8px; padding: 9px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; font-size: 12px; }
.sp-subject-name { font-weight: 700; color: #0f172a; flex: 1; }
.sp-subject-code { font-size: 10px; font-weight: 800; color: #64748b; background: #e2e8f0; padding: 2px 7px; border-radius: 999px; letter-spacing: .04em; }
.sp-subject-badge { font-size: 9px; font-weight: 800; padding: 3px 8px; border-radius: 999px; text-transform: uppercase; letter-spacing: .04em; }
.sp-subject-badge.mandatory { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
.sp-subject-badge.optional { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
.sp-subjects-empty { margin: 0; font-size: 12px; color: #94a3b8; font-style: italic; }

html.dark-theme .sp-shell { border-top-color: #334155; }
html.dark-theme .sp-card, html.dark-theme .sp-section { background: #1e293b; border-color: #334155; }
html.dark-theme .sp-header h2, html.dark-theme .sp-id-info h3, html.dark-theme .sp-row-value, html.dark-theme .sp-subject-name, html.dark-theme .sp-subjects-summary b { color: #f8fafc; }
html.dark-theme .sp-header p, html.dark-theme .sp-row-label, html.dark-theme .sp-id-email, html.dark-theme .sp-footer, html.dark-theme .sp-subjects-summary { color: #94a3b8; }
html.dark-theme .sp-photo { background: #312e81; color: #a5b4fc; }
html.dark-theme .sp-tag { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .sp-tag.primary { background: #1e3a8a; border-color: #1d4ed8; color: #93c5fd; }
html.dark-theme .sp-row { border-bottom-color: #334155; }
html.dark-theme .sp-footer { background: #0f172a; border-color: #334155; }
html.dark-theme .sp-section-warn { background: #422006; border-color: #78350f; }
html.dark-theme .sp-section-warn .sp-section-head { color: #fbbf24; }
html.dark-theme .sp-refresh { background: #1e293b; border-color: #334155; color: #cbd5e1; }
html.dark-theme .sp-back { background: #1e293b; border-color: #334155; color: #cbd5e1; }
html.dark-theme .sp-error { background: #7f1d1d; color: #fecaca; border-color: #991b1b; }
html.dark-theme .sp-subject-item { background: #0f172a; border-color: #334155; }
html.dark-theme .sp-subject-code { background: #334155; color: #cbd5e1; }
@media(max-width: 640px) {
  .sp-grid { grid-template-columns: 1fr; }
  .sp-id-card { grid-template-columns: 1fr; text-align: center; }
  .sp-photo { margin: 0 auto; }
  .sp-tags { justify-content: center; }
  .sp-id-email { justify-content: center; }
  .sp-row { grid-template-columns: 1fr; }
  .sp-row-value { text-align: left; }
}
`;