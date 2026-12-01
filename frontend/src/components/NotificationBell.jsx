import { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, Check, Loader2 } from 'lucide-react';
import { secureFetch } from '../auth/authApi';

export default function NotificationBell({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  const fetchUnread = useCallback(async () => {
    try {
      const res = await secureFetch('/api/notifications/unread-count');
      if (res.ok) {
        const data = await res.json();
        setUnread(data.count || 0);
      }
    } catch { /* silent */ }
  }, []);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await secureFetch('/api/notifications?limit=20');
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
        setUnread(data.unread || 0);
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchUnread);
    const interval = setInterval(fetchUnread, 45000);
    return () => clearInterval(interval);
  }, [fetchUnread]);

  useEffect(() => {
    if (open) void Promise.resolve().then(fetchList);
  }, [open, fetchList]);

  useEffect(() => {
    const handleClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleOpen = async (n) => {
    if (!n.isRead) {
      try {
        await secureFetch(`/api/notifications/${n._id}/read`, { method: 'PATCH' });
        setItems((prev) => prev.map((x) => x._id === n._id ? { ...x, isRead: true } : x));
        setUnread((c) => Math.max(0, c - 1));
      } catch { /* silent */ }
    }
    if (onNavigate) onNavigate(n.link || '', n);
    setOpen(false);
  };

  const handleMarkAll = async () => {
    try {
      await secureFetch('/api/notifications/read-all', { method: 'PATCH' });
      setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
      setUnread(0);
    } catch { /* silent */ }
  };

  return (
    <div ref={dropdownRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="nb-btn"
        onClick={() => setOpen((o) => !o)}
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="nb-badge">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>

      {open && (
        <div className="nb-dropdown">
          <div className="nb-head">
            <b>Notifications</b>
            {unread > 0 && (
              <button className="nb-mark-all" onClick={handleMarkAll}>
                <Check size={12} /> Mark all read
              </button>
            )}
          </div>
          <div className="nb-list">
            {loading ? (
              <div className="nb-empty"><Loader2 size={16} className="nb-spin" /> Loading…</div>
            ) : items.length === 0 ? (
              <div className="nb-empty">No notifications yet.</div>
            ) : (
              items.map((n) => (
                <button
                  key={n._id}
                  className={`nb-item ${n.isRead ? '' : 'unread'}`}
                  onClick={() => handleOpen(n)}
                >
                  <div className="nb-item-dot" />
                  <div className="nb-item-body">
                    <b className="nb-item-title">{n.title}</b>
                    {n.message && <p className="nb-item-msg">{n.message}</p>}
                    <span className="nb-item-time">{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <style>{`
        .nb-btn { position: relative; background: none; border: 0; color: inherit; cursor: pointer; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; transition: background 0.15s; }
        .nb-btn:hover { background: rgba(148,163,184,0.15); }
        .nb-badge { position: absolute; top: 4px; right: 4px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: #ef4444; color: #fff; font-size: 10px; font-weight: 800; display: grid; place-items: center; border: 2px solid #fff; }
        .nb-dropdown { position: absolute; top: calc(100% + 8px); right: 0; width: 340px; max-height: 460px; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; box-shadow: 0 20px 40px rgba(15,23,42,0.15); z-index: 500; display: flex; flex-direction: column; overflow: hidden; }
        .nb-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid #e2e8f0; }
        .nb-head b { font-size: 13px; color: #0f172a; }
        .nb-mark-all { display: inline-flex; align-items: center; gap: 4px; background: none; border: 0; color: #2563eb; font-size: 11px; font-weight: 700; cursor: pointer; }
        .nb-list { overflow-y: auto; flex: 1; }
        .nb-empty { padding: 24px 14px; text-align: center; color: #94a3b8; font-size: 12px; display: flex; align-items: center; justify-content: center; gap: 6px; }
        .nb-item { display: flex; gap: 10px; padding: 10px 14px; background: none; border: 0; border-bottom: 1px solid #f1f5f9; text-align: left; cursor: pointer; width: 100%; transition: background 0.1s; }
        .nb-item:hover { background: #f8fafc; }
        .nb-item.unread { background: #eff6ff; }
        .nb-item-dot { width: 6px; height: 6px; border-radius: 50%; background: transparent; margin-top: 7px; flex-shrink: 0; }
        .nb-item.unread .nb-item-dot { background: #2563eb; }
        .nb-item-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .nb-item-title { font-size: 12px; color: #0f172a; font-weight: 700; }
        .nb-item-msg { margin: 0; font-size: 11px; color: #64748b; line-height: 1.4; }
        .nb-item-time { font-size: 10px; color: #94a3b8; }
        .nb-spin { animation: nbSpin 0.8s linear infinite; }
        @keyframes nbSpin { to { transform: rotate(360deg); } }
        .dark .nb-badge, html.dark-theme .nb-badge { border-color: #1e293b; }
        .dark .nb-dropdown, html.dark-theme .nb-dropdown { background: #1e293b; border-color: #334155; }
        .dark .nb-head, html.dark-theme .nb-head { border-bottom-color: #334155; }
        .dark .nb-head b, html.dark-theme .nb-head b { color: #f8fafc; }
        .dark .nb-item, html.dark-theme .nb-item { border-bottom-color: #334155; }
        .dark .nb-item:hover, html.dark-theme .nb-item:hover { background: #0f172a; }
        .dark .nb-item.unread, html.dark-theme .nb-item.unread { background: #1e3a8a; }
        .dark .nb-item-title, html.dark-theme .nb-item-title { color: #f8fafc; }
        .dark .nb-item-msg, html.dark-theme .nb-item-msg { color: #cbd5e1; }
        .dark .nb-item-time, html.dark-theme .nb-item-time { color: #64748b; }
      `}</style>
    </div>
  );
}