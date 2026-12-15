import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock3, ShieldCheck, X } from 'lucide-react';
import { secureFetch } from '../auth/authApi';
import useDashboardNavigationContainer from '../hooks/useDashboardNavigationContainer';

const OPTIONS = [10, 15, 30];

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user_data') || '{}');
  } catch {
    return {};
  }
}

export default function SessionTimeoutSettings() {
  const navigationContainer = useDashboardNavigationContainer();
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(() => {
    const current = Number(getStoredUser().sessionIdleTimeoutMinutes);
    return OPTIONS.includes(current) ? current : 30;
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const savePreference = async (event) => {
    const selected = Number(event.target.value);
    setMinutes(selected);
    setError('');
    setSaving(true);
    try {
      const response = await secureFetch('/api/auth/session-preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionIdleTimeoutMinutes: selected }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save your preference.');
      const user = getStoredUser();
      localStorage.setItem('user_data', JSON.stringify({ ...user, ...result.user }));
    } catch (saveError) {
      setError(saveError.message || 'Could not save your preference.');
      const current = Number(getStoredUser().sessionIdleTimeoutMinutes);
      setMinutes(OPTIONS.includes(current) ? current : 30);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {navigationContainer && createPortal(
        <div className="sk-session-settings">
          <button
            type="button"
            className="sk-session-trigger"
            aria-label="Session timer settings"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <Clock3 size={17} />
            <span>Session timer</span>
          </button>
          {open && (
            <section className="sk-session-panel" aria-label="Session security preferences">
              <div className="sk-session-heading">
                <span className="sk-session-icon"><ShieldCheck size={17} /></span>
                <div>
                  <strong>Session security</strong>
                  <p>Choose when inactivity signs you out.</p>
                </div>
                <button type="button" aria-label="Close session settings" onClick={() => setOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <label htmlFor="sk-session-timeout">Sign out after</label>
              <select
                id="sk-session-timeout"
                value={minutes}
                onChange={savePreference}
                disabled={saving}
              >
                {OPTIONS.map((option) => (
                  <option key={option} value={option}>{option} minutes</option>
                ))}
              </select>
              <p className="sk-session-note">Your inactivity limit applies across your account. Sessions also end after 12 hours.</p>
              {saving && <p role="status">Saving preference…</p>}
              {error && <p className="sk-session-error" role="alert">{error}</p>}
            </section>
          )}
        </div>,
        navigationContainer
      )}
      <style>{`
        .sk-session-settings { position: relative; z-index: 1; width: 100%; margin-top: 6px; font-family: inherit; }
        .sk-session-trigger { width: 100%; min-height: 40px; display: flex; align-items: center; justify-content: flex-start; gap: 10px; padding: 0 12px; border: 0; border-radius: 10px; color: inherit; background: transparent; box-shadow: none; font: 600 13px/1 system-ui, sans-serif; text-align: left; cursor: pointer; }
        .sk-session-trigger:hover, .sk-session-trigger:focus-visible { background: rgb(148 163 184 / 14%); outline: 2px solid #d7a33b; outline-offset: 1px; }
        .sk-session-trigger svg { flex: 0 0 auto; }
        .sk-session-panel { position: static; width: 100%; max-height: 38vh; overflow-y: auto; box-sizing: border-box; margin-top: 8px; padding: 14px; border: 1px solid #dfe8e2; border-radius: 12px; color: #17231e; background: #fff; box-shadow: 0 8px 22px #102f2020; }
        .sk-session-heading { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 16px; }
        .sk-session-heading > div { flex: 1; }
        .sk-session-heading strong { display: block; font-size: 14px; }
        .sk-session-heading p, .sk-session-note { margin: 4px 0 0; color: #64736c; font-size: 12px; line-height: 1.5; }
        .sk-session-icon { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 9px; color: #145b43; background: #edf5f0; }
        .sk-session-heading button { padding: 3px; border: 0; color: #64736c; background: transparent; cursor: pointer; }
        .sk-session-panel label { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 700; }
        .sk-session-panel select { width: 100%; padding: 10px; border: 1px solid #dfe8e2; border-radius: 8px; color: #17231e; background: #fff; font: inherit; }
        .sk-session-note { margin-top: 10px; }
        .sk-session-error { margin: 8px 0 0; color: #a22d2d; font-size: 12px; }
      `}</style>
    </>
  );
}
