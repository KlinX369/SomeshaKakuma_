import React, { useState, useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Plus, X, Trash2, Bell, CalendarDays } from 'lucide-react';

const STORAGE_KEY = 'sk_calendar_reminders_v1';

const loadReminders = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
};

const saveReminders = (r) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(r)); } catch (_) {}
};

const isoDate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

const buildMonthGrid = (year, month) => {
  const first = new Date(year, month, 1);
  const startDay = first.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  // Leading blanks (from previous month)
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  // Trailing blanks so grid is full weeks
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
};

export default function CalendarTab() {
  const [reminders, setReminders] = useState([]);
  const [today] = useState(() => new Date());
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(null);
  const [composer, setComposer] = useState(null); // { dateISO, title, time, notes }

  useEffect(() => { setReminders(loadReminders()); }, []);
  useEffect(() => { saveReminders(reminders); }, [reminders]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const todayISO = isoDate(today);

  const remindersByDate = useMemo(() => {
    const map = {};
    reminders.forEach((r) => {
      if (!map[r.date]) map[r.date] = [];
      map[r.date].push(r);
    });
    return map;
  }, [reminders]);

  const upcoming = useMemo(() => {
    const list = reminders
      .filter((r) => r.date >= todayISO)
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    return list.slice(0, 6);
  }, [reminders, todayISO]);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  const openComposer = (dateISO) => {
    setComposer({ dateISO, title: '', time: '', notes: '' });
  };

  const saveReminder = () => {
    if (!composer || !composer.title.trim()) return;
    setReminders((prev) => [
      ...prev,
      {
        id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: composer.dateISO,
        title: composer.title.trim(),
        time: composer.time || '',
        notes: composer.notes.trim(),
        createdAt: Date.now(),
      },
    ]);
    setComposer(null);
  };

  const deleteReminder = (id) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const selectedReminders = selectedDate ? (remindersByDate[selectedDate] || []) : [];

  return (
    <div className="cal-wrap">
      <style>{calCss}</style>

      <div className="cal-layout">
        <section className="cal-card">
          <header className="cal-header">
            <button className="cal-nav-btn" onClick={prevMonth} aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <h3>{monthLabel}</h3>
            <button className="cal-nav-btn" onClick={nextMonth} aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </header>

          <div className="cal-grid-head">
            {dayNames.map((d) => <span key={d}>{d}</span>)}
          </div>

          <div className="cal-grid">
            {cells.map((date, idx) => {
              if (!date) return <div key={idx} className="cal-cell blank" />;
              const iso = isoDate(date);
              const isToday = iso === todayISO;
              const isSelected = selectedDate === iso;
              const dayReminders = remindersByDate[iso] || [];
              return (
                <button
                  key={idx}
                  className={`cal-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedDate(iso)}
                  onDoubleClick={() => openComposer(iso)}
                >
                  <span className="cal-daynum">{date.getDate()}</span>
                  {dayReminders.length > 0 && (
                    <span className="cal-dot" aria-label={`${dayReminders.length} reminder(s)`} />
                  )}
                </button>
              );
            })}
          </div>

          <p className="cal-hint">
            Click a date to view reminders. Double-click to add one quickly.
          </p>
        </section>

        <aside className="cal-side">
          <div className="cal-side-block">
            <div className="cal-side-head">
              <Bell size={14} />
              <h4>Upcoming</h4>
            </div>
            {upcoming.length === 0 ? (
              <p className="cal-empty">No upcoming reminders.</p>
            ) : (
              <ul className="cal-list">
                {upcoming.map((r) => (
                  <li key={r.id} className="cal-item">
                    <span className="cal-item-date">
                      {new Date(r.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    <div className="cal-item-body">
                      <b>{r.title}</b>
                      {r.time && <span className="cal-item-time">{r.time}</span>}
                    </div>
                    <button
                      className="cal-item-del"
                      onClick={() => deleteReminder(r.id)}
                      aria-label="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selectedDate && (
            <div className="cal-side-block">
              <div className="cal-side-head">
                <CalendarDays size={14} />
                <h4>
                  {new Date(selectedDate).toLocaleDateString(undefined, {
                    weekday: 'short', month: 'short', day: 'numeric',
                  })}
                </h4>
              </div>
              {selectedReminders.length === 0 ? (
                <p className="cal-empty">No reminders on this day.</p>
              ) : (
                <ul className="cal-list">
                  {selectedReminders.map((r) => (
                    <li key={r.id} className="cal-item">
                      <span className="cal-item-date">{r.time || '—'}</span>
                      <div className="cal-item-body">
                        <b>{r.title}</b>
                        {r.notes && <span className="cal-item-time">{r.notes}</span>}
                      </div>
                      <button
                        className="cal-item-del"
                        onClick={() => deleteReminder(r.id)}
                        aria-label="Delete"
                      >
                        <Trash2 size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button className="cal-add-btn" onClick={() => openComposer(selectedDate)}>
                <Plus size={13} /> Add reminder
              </button>
            </div>
          )}
        </aside>
      </div>

      {composer && (
        <div className="cal-modal-bg" onClick={() => setComposer(null)}>
          <div className="cal-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cal-modal-head">
              <h3>New reminder</h3>
              <button className="cal-modal-x" onClick={() => setComposer(null)}>
                <X size={16} />
              </button>
            </div>
            <label className="cal-field">
              <span>Date</span>
              <input
                type="date"
                value={composer.dateISO}
                onChange={(e) => setComposer((c) => ({ ...c, dateISO: e.target.value }))}
              />
            </label>
            <label className="cal-field">
              <span>Title</span>
              <input
                type="text"
                autoFocus
                maxLength={120}
                placeholder="e.g. Biology revision"
                value={composer.title}
                onChange={(e) => setComposer((c) => ({ ...c, title: e.target.value }))}
              />
            </label>
            <label className="cal-field">
              <span>Time (optional)</span>
              <input
                type="time"
                value={composer.time}
                onChange={(e) => setComposer((c) => ({ ...c, time: e.target.value }))}
              />
            </label>
            <label className="cal-field">
              <span>Notes (optional)</span>
              <textarea
                rows={2}
                maxLength={300}
                value={composer.notes}
                onChange={(e) => setComposer((c) => ({ ...c, notes: e.target.value }))}
              />
            </label>
            <div className="cal-modal-actions">
              <button className="cal-btn ghost" onClick={() => setComposer(null)}>Cancel</button>
              <button
                className="cal-btn primary"
                onClick={saveReminder}
                disabled={!composer.title.trim()}
              >
                Save reminder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const calCss = `
.cal-wrap {
  --cal-text: #0f172a;
  --cal-muted: #64748b;
  --cal-border: #e2e8f0;
  --cal-surface: #fff;
  --cal-bg: #f8fafc;
  --cal-accent: #2563eb;
  font-family: Inter, system-ui, sans-serif;
  color: var(--cal-text);
  padding: 4px 18px 18px;
}
html.dark-theme .cal-wrap {
  --cal-text: #f8fafc;
  --cal-muted: #94a3b8;
  --cal-border: #334155;
  --cal-surface: #1e293b;
  --cal-bg: #0f172a;
}
.cal-layout { display: grid; grid-template-columns: 1fr 320px; gap: 16px; }
.cal-card {
  background: var(--cal-surface); border: 1px solid var(--cal-border);
  border-radius: 14px; padding: 16px;
}
.cal-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 12px;
}
.cal-header h3 { margin: 0; font-size: 15px; font-weight: 700; }
.cal-nav-btn {
  width: 30px; height: 30px; border-radius: 7px;
  background: var(--cal-bg); border: 1px solid var(--cal-border);
  color: var(--cal-muted); cursor: pointer;
  display: grid; place-items: center;
}
.cal-nav-btn:hover { color: var(--cal-text); border-color: var(--cal-accent); }
.cal-grid-head {
  display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px;
  margin-bottom: 4px;
}
.cal-grid-head span {
  font-size: 10px; font-weight: 800; text-transform: uppercase;
  color: var(--cal-muted); text-align: center; padding: 6px 0;
  letter-spacing: 0.06em;
}
.cal-grid {
  display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px;
}
.cal-cell {
  aspect-ratio: 1.1;
  background: var(--cal-bg); border: 1px solid transparent;
  border-radius: 8px; cursor: pointer;
  display: flex; flex-direction: column;
  align-items: center; justify-content: center;
  color: var(--cal-text); font-family: inherit;
  font-size: 12px; font-weight: 600;
  position: relative;
  transition: all 0.12s;
}
.cal-cell.blank { background: transparent; cursor: default; }
.cal-cell:hover { border-color: var(--cal-accent); }
.cal-cell.today { background: #dbeafe; color: #1d4ed8; }
html.dark-theme .cal-cell.today { background: #1e3a8a; color: #93c5fd; }
.cal-cell.selected { border-color: var(--cal-accent); background: #eff6ff; color: #1d4ed8; }
html.dark-theme .cal-cell.selected { background: #1e3a8a; color: #93c5fd; }
.cal-daynum { line-height: 1; }
.cal-dot {
  position: absolute; bottom: 5px;
  width: 5px; height: 5px; border-radius: 50%;
  background: var(--cal-accent);
}
.cal-hint {
  margin: 12px 0 0; font-size: 10.5px; color: var(--cal-muted);
  text-align: center;
}
.cal-side { display: flex; flex-direction: column; gap: 12px; }
.cal-side-block {
  background: var(--cal-surface); border: 1px solid var(--cal-border);
  border-radius: 12px; padding: 14px;
}
.cal-side-head {
  display: flex; align-items: center; gap: 6px;
  color: var(--cal-muted); margin-bottom: 10px;
}
.cal-side-head h4 { margin: 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; }
.cal-empty { font-size: 11.5px; color: var(--cal-muted); margin: 0; }
.cal-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.cal-item {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; background: var(--cal-bg);
  border-radius: 8px; font-size: 12px;
}
.cal-item-date {
  font-size: 10px; font-weight: 800; color: var(--cal-accent);
  flex-shrink: 0; min-width: 44px;
}
.cal-item-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.cal-item-body b {
  font-size: 12px; color: var(--cal-text); font-weight: 600;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cal-item-time { font-size: 10px; color: var(--cal-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cal-item-del {
  background: none; border: 0; color: var(--cal-muted);
  cursor: pointer; padding: 3px; border-radius: 4px; flex-shrink: 0;
}
.cal-item-del:hover { color: #ef4444; }
.cal-add-btn {
  width: 100%; margin-top: 10px;
  padding: 8px; border-radius: 7px;
  background: var(--cal-accent); color: #fff; border: 0;
  font-size: 11.5px; font-weight: 700; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 5px;
}
.cal-add-btn:hover { filter: brightness(1.05); }
.cal-modal-bg {
  position: fixed; inset: 0; background: rgba(15,23,42,.55);
  backdrop-filter: blur(4px); z-index: 3000;
  display: grid; place-items: center; padding: 20px;
}
.cal-modal {
  background: var(--cal-surface); border: 1px solid var(--cal-border);
  border-radius: 14px; padding: 18px; width: min(100%, 420px);
  display: flex; flex-direction: column; gap: 10px;
}
.cal-modal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.cal-modal-head h3 { margin: 0; font-size: 15px; font-weight: 800; }
.cal-modal-x { background: none; border: 0; color: var(--cal-muted); cursor: pointer; }
.cal-field { display: flex; flex-direction: column; gap: 4px; }
.cal-field span { font-size: 11px; font-weight: 700; color: var(--cal-muted); }
.cal-field input, .cal-field textarea {
  padding: 8px 10px; border-radius: 8px;
  border: 1px solid var(--cal-border); background: var(--cal-bg);
  color: var(--cal-text); font-family: inherit; font-size: 13px;
  outline: none; width: 100%; box-sizing: border-box;
}
.cal-field input:focus, .cal-field textarea:focus { border-color: var(--cal-accent); }
.cal-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.cal-btn {
  padding: 8px 14px; border-radius: 8px;
  font-size: 12px; font-weight: 700; cursor: pointer; border: 0;
}
.cal-btn.ghost { background: var(--cal-bg); color: var(--cal-text); border: 1px solid var(--cal-border); }
.cal-btn.primary { background: var(--cal-accent); color: #fff; }
.cal-btn.primary:disabled { opacity: 0.5; cursor: not-allowed; }
@media (max-width: 900px) {
  .cal-layout { grid-template-columns: 1fr; }
  .cal-cell { aspect-ratio: 1; font-size: 11px; }
}
`;