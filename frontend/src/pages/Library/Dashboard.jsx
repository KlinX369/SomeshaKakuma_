import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Archive, ArrowDownLeft, ArrowUpRight, Bell, BookOpen,
  BookOpenCheck, CalendarDays, Check, ChevronDown,
  ChevronRight, CircleAlert, Clock3, Filter,
  Gauge, Library, Mail, Menu, MoreHorizontal, Plus, Search, Settings,
  ShieldCheck, Sparkles, Users, X, Bookmark,
  ChartNoAxesCombined, Headphones, RefreshCw, Clock,
  BookPlus, UserPlus, ClipboardList, RotateCcw, PanelLeftClose
} from "lucide-react";

/*
 * SomeshaKakuma — Librarian Dashboard
 *
 * Expected API contract (change API_BASE / paths to match your server):
 * GET  /api/librarian/dashboard?range=30d
 *   { libraryActivity:{booksBorrowed:{value,change},booksReturned:{value,change}},
 *     libraryStatus:{activeMembers:{value,change},overdueReturns:{value,change}},
 *     collection:{total,capacity,updatedAt},
 *     distribution:[{name,value,color?}],
 *     borrowingActivity:[{id,bookId,title,borrower,status,dueDate}],
 *     readingClubs:[{id,name,members,initials?}],
 *     borrowingByHour:[{day,hours:[{hour,count}]}],
 *     recentActivity:[{id,title,description,time,type}] }
 * GET  /api/librarian/borrowings?range=30d
 * POST /api/librarian/reading-clubs  { name }
 * POST /api/librarian/quick-add      { type, ...formValues }
 * PATCH /api/librarian/borrowings/:id { status }
 *
 * You can override the API root with VITE_API_URL or REACT_APP_API_URL.
 * Optional props:
 *   apiBase, onNavigate(page), onAction(action, payload), userName
 */

const API_BASE =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) ||
  globalThis.process?.env?.REACT_APP_API_URL ||
  "";

const RANGE_OPTIONS = [
  { label: "Last 7 Days", value: "7d" },
  { label: "Last 30 Days", value: "30d" },
  { label: "Last 90 Days", value: "90d" },
  { label: "This Year", value: "year" }
];

const NAV_GROUPS = [
  {
    label: "Library",
    items: [
      { label: "Dashboard", icon: Gauge, page: "dashboard" },
      { label: "Catalog", icon: BookOpen, page: "catalog" },
      { label: "Members", icon: Users, page: "members" },
      { label: "Reservations", icon: CalendarDays, page: "reservations" },
      { label: "Analytics", icon: ChartNoAxesCombined, page: "analytics" }
    ]
  },
  {
    label: "Quick Access",
    items: [
      { label: "New Arrivals", icon: Sparkles, page: "new-arrivals" },
      { label: "Overdue Returns", icon: CircleAlert, page: "overdue" }
    ]
  }
];

const FALLBACK_DATA = {
  libraryActivity: {
    booksBorrowed: { value: 0, change: 0 },
    booksReturned: { value: 0, change: 0 }
  },
  libraryStatus: {
    activeMembers: { value: 0, change: 0 },
    overdueReturns: { value: 0, change: 0 }
  },
  collection: { total: 0, capacity: 15000, updatedAt: null },
  distribution: [
    { name: "Fiction", value: 0 },
    { name: "Self-Development", value: 0 },
    { name: "Novel", value: 0 },
    { name: "History", value: 0 }
  ],
  borrowingActivity: [],
  readingClubs: [],
  borrowingByHour: [],
  recentActivity: []
};

const number = (value) =>
  new Intl.NumberFormat("en-US").format(Number(value || 0));

const percent = (value) => {
  const n = Number(value || 0);
  return `${n > 0 ? "+" : ""}${n}%`;
};

const relativeDate = (date) => {
  if (!date) return "Not available";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return String(date);
  return `Updated ${parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short"
  })}`;
};

const statusClass = (status = "") => {
  const normalized = status.toLowerCase();
  if (normalized.includes("overdue")) return "sk-status sk-status-overdue";
  if (normalized.includes("return")) return "sk-status sk-status-returned";
  if (normalized.includes("reserv")) return "sk-status sk-status-reserved";
  return "sk-status sk-status-borrowed";
};

function ChangePill({ value }) {
  const positive = Number(value || 0) >= 0;
  return (
    <span className={`sk-change ${positive ? "positive" : "negative"}`}>
      {positive ? <ArrowUpRight size={12} /> : <ArrowDownLeft size={12} />}
      {percent(value)}
    </span>
  );
}

function MetricCard({ icon: Icon, title, value, change, caption }) {
  return (
    <div className="sk-metric">
      <div className="sk-metric-heading">
        <span className="sk-metric-icon"><Icon size={14} /></span>
        <span>{title}</span>
      </div>
      <div className="sk-metric-bottom">
        <div>
          <div className="sk-metric-value">{number(value)}</div>
          <div className="sk-muted sk-small">{caption}</div>
        </div>
        <ChangePill value={change} />
      </div>
    </div>
  );
}

function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="sk-modal-backdrop" onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}>
      <section className={`sk-modal ${wide ? "sk-modal-wide" : ""}`} role="dialog" aria-modal="true">
        <div className="sk-modal-head">
          <h3>{title}</h3>
          <button className="sk-icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export default function Dashboard({
  apiBase = API_BASE,
  onNavigate,
  onAction,
  userName = "Librarian"
}) {
  const [data, setData] = useState(FALLBACK_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [range, setRange] = useState("30d");
  const [activePage, setActivePage] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickType, setQuickType] = useState("book");
  const [quickForm, setQuickForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [clubOpen, setClubOpen] = useState(false);
  const [clubName, setClubName] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState(null);
  const [toast, setToast] = useState("");

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(`${apiBase}${path}`, {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });
    if (!response.ok) {
      const message = await response.text().catch(() => "");
      throw new Error(message || `Request failed (${response.status})`);
    }
    if (response.status === 204) return null;
    return response.json();
  }, [apiBase]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await request(`/api/librarian/dashboard?range=${range}`);
      setData({ ...FALLBACK_DATA, ...(result || {}) });
    } catch (err) {
      setError(err.message || "Unable to load library data.");
    } finally {
      setLoading(false);
    }
  }, [range, request]);

  useEffect(() => {
    void Promise.resolve().then(loadDashboard);
  }, [loadDashboard]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const borrowings = useMemo(() => {
    const source = data.borrowingActivity || [];
    return source.filter((item) => {
      const query = search.trim().toLowerCase();
      const matchesSearch = !query || [
        item.bookId, item.title, item.borrower, item.id
      ].some((field) => String(field || "").toLowerCase().includes(query));
      const matchesFilter =
        filter === "all" ||
        (filter === "overdue" && String(item.status).toLowerCase().includes("overdue")) ||
        (filter === "borrowed" && String(item.status).toLowerCase().includes("borrow"));
      return matchesSearch && matchesFilter;
    });
  }, [data.borrowingActivity, search, filter]);

  const navigate = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
    if (onNavigate) onNavigate(page);
  };

  const notifyAction = (action, payload = {}) => {
    if (onAction) onAction(action, payload);
    else setToast(`${action.replaceAll("-", " ")} selected`);
  };

  const submitQuickAdd = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request("/api/librarian/quick-add", {
        method: "POST",
        body: JSON.stringify({ type: quickType, ...quickForm })
      });
      setQuickOpen(false);
      setQuickForm({});
      setToast(`${quickType[0].toUpperCase()}${quickType.slice(1)} added successfully`);
      await loadDashboard();
    } catch (err) {
      setToast(err.message || "Could not save this record");
    } finally {
      setSaving(false);
    }
  };

  const createClub = async (event) => {
    event.preventDefault();
    if (!clubName.trim()) return;
    setSaving(true);
    try {
      await request("/api/librarian/reading-clubs", {
        method: "POST",
        body: JSON.stringify({ name: clubName.trim() })
      });
      setClubOpen(false);
      setClubName("");
      setToast("Reading club created");
      await loadDashboard();
    } catch (err) {
      setToast(err.message || "Could not create reading club");
    } finally {
      setSaving(false);
    }
  };

  const updateBorrowing = async (item, status) => {
    try {
      await request(`/api/librarian/borrowings/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setToast(`Borrowing marked as ${status.toLowerCase()}`);
      setRowMenu(null);
      await loadDashboard();
    } catch (err) {
      setToast(err.message || "Could not update borrowing");
    }
  };

  const collectionPercent = Math.min(
    100,
    data.collection?.capacity
      ? (Number(data.collection.total || 0) / Number(data.collection.capacity)) * 100
      : 0
  );

  const distribution = (data.distribution || []).map((item, index) => ({
    ...item,
    fill: item.color || ["#a8d8ff", "#444b55", "#303741", "#252b34"][index % 4]
  }));

  const hourlyRows = data.borrowingByHour || [];
  const hourLabels = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];
  const getHourValue = (day, hour) => {
    const row = hourlyRows.find((item) => item.day === day);
    if (!row) return 0;
    if (Array.isArray(row.hours)) {
      const found = row.hours.find((item) => String(item.hour) === String(hour));
      return Number(found?.count || 0);
    }
    return Number(row[hour] || 0);
  };
  const maxHourValue = Math.max(
    1,
    ...hourlyRows.flatMap((row) =>
      Array.isArray(row.hours) ? row.hours.map((h) => Number(h.count || 0)) : []
    )
  );

  const navItem = (item) => (
    <button
      key={item.page}
      className={`sk-nav-item ${activePage === item.page ? "active" : ""}`}
      onClick={() => navigate(item.page)}
    >
      <item.icon size={15} strokeWidth={1.8} />
      <span>{item.label}</span>
    </button>
  );

  return (
    <div className="sk-dashboard">
      <style>{styles}</style>
      <aside className={`sk-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sk-brand">
          <div className="sk-brand-mark"><Library size={17} /></div>
          <span>SomeshaKakuma</span>
          <ChevronDown size={13} className="sk-brand-chevron" />
          <button className="sk-sidebar-collapse" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <PanelLeftClose size={15} />
          </button>
        </div>

        <div className="sk-sidebar-search">
          <Search size={13} />
          <input
            aria-label="Search books"
            placeholder="Search books..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd>⌘ K</kbd>
        </div>

        <nav className="sk-navigation">
          {NAV_GROUPS.map((group) => (
            <div className="sk-nav-group" key={group.label}>
              <div className="sk-nav-label">{group.label}</div>
              {group.items.map(navItem)}
            </div>
          ))}
        </nav>

        <div className="sk-capacity-card">
          <div className="sk-capacity-title"><Sparkles size={13} /> LIBRARY CAPACITY</div>
          <div className="sk-capacity-sub">Updated collection capacity</div>
          <div className="sk-capacity-numbers">
            <strong>{number(data.collection?.total)}</strong>
            <span>/ {number(data.collection?.capacity)} books</span>
            <b>{Math.round(collectionPercent)}%</b>
          </div>
          <div className="sk-progress"><span style={{ width: `${collectionPercent}%` }} /></div>
          <button onClick={() => navigate("catalog")}>Manage Library</button>
        </div>

        <div className="sk-sidebar-bottom">
          <div className="sk-nav-label">Support</div>
          <button className="sk-nav-item" onClick={() => notifyAction("support")}>
            <Headphones size={15} /><span>Support</span>
          </button>
          <button className="sk-nav-item" onClick={() => navigate("settings")}>
            <Settings size={15} /><span>Settings</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && <button className="sk-mobile-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}

      <main className="sk-main">
        <header className="sk-topbar">
          <div className="sk-breadcrumb">
            <button className="sk-mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={18} />
            </button>
            <span>SomeshaKakuma</span>
            <span className="sk-breadcrumb-slash">/</span>
            <strong><Gauge size={13} /> {activePage === "dashboard" ? "Dashboard" : activePage.replaceAll("-", " ").replace(/\b\w/g, (c) => c.toUpperCase())}</strong>
          </div>
          <div className="sk-top-actions">
            <button className="sk-icon-button" aria-label="Messages" onClick={() => notifyAction("messages")}>
              <Mail size={16} />
            </button>
            <div className="sk-popover-wrap">
              <button className="sk-icon-button sk-notification-button" aria-label="Notifications" onClick={() => setNotificationsOpen(!notificationsOpen)}>
                <Bell size={16} /><i />
              </button>
              {notificationsOpen && (
                <div className="sk-popover sk-notifications">
                  <div className="sk-popover-title">Notifications</div>
                  {(data.recentActivity || []).slice(0, 4).map((item) => (
                    <div className="sk-notification" key={item.id}>
                      <span className="sk-notification-dot" />
                      <div><strong>{item.title}</strong><p>{item.description}</p><small>{item.time}</small></div>
                    </div>
                  ))}
                  {!data.recentActivity?.length && <p className="sk-empty-small">No new notifications.</p>}
                </div>
              )}
            </div>
            <button className="sk-quick-add" onClick={() => { setQuickType("book"); setQuickOpen(true); }}>
              <Plus size={14} /> <span>Quick Add</span>
            </button>
          </div>
        </header>

        <section className="sk-welcome-row">
          <div>
            <h1>Welcome back, {userName}!</h1>
            <p className="sk-mobile-subtitle">Here’s what’s happening in your library today.</p>
          </div>
          <div className="sk-welcome-actions">
            <div className="sk-popover-wrap">
              <button className="sk-date-button" onClick={() => setRangeOpen(!rangeOpen)}>
                <CalendarDays size={13} />
                {RANGE_OPTIONS.find((item) => item.value === range)?.label || "Last 30 Days"}
                <ChevronDown size={13} />
              </button>
              {rangeOpen && (
                <div className="sk-popover sk-range-menu">
                  {RANGE_OPTIONS.map((item) => (
                    <button key={item.value} onClick={() => { setRange(item.value); setRangeOpen(false); }}>
                      {item.label}{range === item.value && <Check size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="sk-view-activity" onClick={() => setActivityOpen(true)}>
              <Activity size={13} /> View Activity
            </button>
          </div>
        </section>

        {error && (
          <div className="sk-error">
            <CircleAlert size={15} />
            <span>{error} Check your API route and server connection.</span>
            <button onClick={loadDashboard}><RefreshCw size={13} /> Retry</button>
          </div>
        )}

        <section className="sk-section">
          <div className="sk-section-heading">
            <span>Library Activity</span>
            <button className="sk-more-button" onClick={() => notifyAction("library-activity-options")} aria-label="Library activity options"><MoreHorizontal size={17} /></button>
          </div>
          <div className="sk-metrics-grid">
            <MetricCard
              icon={BookOpen}
              title="Books Borrowed"
              value={data.libraryActivity?.booksBorrowed?.value}
              change={data.libraryActivity?.booksBorrowed?.change}
              caption="vs last period"
            />
            <MetricCard
              icon={RotateCcw}
              title="Books Returned"
              value={data.libraryActivity?.booksReturned?.value}
              change={data.libraryActivity?.booksReturned?.change}
              caption="vs last period"
            />
            <MetricCard
              icon={Users}
              title="Active Members"
              value={data.libraryStatus?.activeMembers?.value}
              change={data.libraryStatus?.activeMembers?.change}
              caption="this month"
            />
            <MetricCard
              icon={Clock3}
              title="Overdue Returns"
              value={data.libraryStatus?.overdueReturns?.value}
              change={data.libraryStatus?.overdueReturns?.change}
              caption="vs last period"
            />
          </div>
        </section>

        <section className="sk-middle-grid">
          <div className="sk-panel sk-capacity-panel">
            <div className="sk-panel-heading">
              <div><Archive size={14} /><span>Collection Capacity</span></div>
              <button className="sk-more-button" onClick={() => notifyAction("collection-options")} aria-label="Collection options"><MoreHorizontal size={17} /></button>
            </div>
            <div className="sk-gauge-area">
              <div className="sk-gauge-labels">
                <span>500</span><span>1000</span><span>2000</span><span>4000</span><span>6000</span><span>8000</span><span>10000</span>
              </div>
              <div className="sk-gauge">
                <div className="sk-gauge-track" />
                <div className="sk-gauge-fill" style={{ "--gauge-value": `${collectionPercent}%` }} />
                <div className="sk-gauge-inner">
                  <strong>{number(data.collection?.total)}</strong>
                  <span>Current library collection</span>
                  <small>{relativeDate(data.collection?.updatedAt)}</small>
                </div>
              </div>
            </div>
          </div>

          <div className="sk-panel sk-distribution-panel">
            <div className="sk-panel-heading">
              <div><Bookmark size={14} /><span>Library Distribution</span></div>
              <button className="sk-more-button" onClick={() => notifyAction("distribution-options")} aria-label="Distribution options"><MoreHorizontal size={17} /></button>
            </div>
            <div className="sk-distribution-content">
              <div className="sk-distribution-bars">
                {distribution.map((item) => {
                  const max = Math.max(1, ...distribution.map((d) => Number(d.value || 0)));
                  return (
                    <div className="sk-distribution-row" key={item.name}>
                      <span>{item.name}</span>
                      <div className="sk-bar-track">
                        <div className="sk-bar-fill" style={{ width: `${(Number(item.value || 0) / max) * 100}%`, background: item.fill }} />
                      </div>
                      <b>{number(item.value)}</b>
                    </div>
                  );
                })}
              </div>
              <div className="sk-distribution-footer">
                <span>0</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span>
              </div>
            </div>
          </div>
        </section>

        <section className="sk-bottom-grid">
          <div className="sk-panel sk-borrowing-panel">
            <div className="sk-panel-heading sk-borrowing-heading">
              <div><BookOpenCheck size={14} /><span>Borrowing Activity</span></div>
              <div className="sk-table-tools">
                <label className="sk-table-search">
                  <Search size={13} />
                  <input placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} />
                  {search && <button onClick={() => setSearch("")} aria-label="Clear search"><X size={12} /></button>}
                </label>
                <div className="sk-popover-wrap">
                  <button className={`sk-filter-button ${filter !== "all" ? "selected" : ""}`} onClick={() => setFilterOpen(!filterOpen)}>
                    <Filter size={12} /> Filter
                  </button>
                  {filterOpen && (
                    <div className="sk-popover sk-filter-menu">
                      {[["all", "All records"], ["borrowed", "Borrowed"], ["overdue", "Overdue"]].map(([value, label]) => (
                        <button key={value} onClick={() => { setFilter(value); setFilterOpen(false); }}>
                          {label}{filter === value && <Check size={12} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="sk-table-wrap">
              <table className="sk-table">
                <thead><tr>
                  <th>Borrowing ID</th><th>Book</th><th>Status</th><th>Action</th>
                </tr></thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan="4" className="sk-table-message">Loading borrowing records...</td></tr>
                  ) : borrowings.length ? borrowings.slice(0, 6).map((item) => (
                    <tr key={item.id}>
                      <td className="sk-id-cell">{item.id || item.bookId || "—"}</td>
                      <td className="sk-book-cell">
                        <strong>{item.title || "Untitled book"}</strong>
                        <small>{item.borrower || "Borrower not provided"}</small>
                      </td>
                      <td><span className={statusClass(item.status)}>{item.status || "Borrowed"}</span></td>
                      <td>
                        <div className="sk-row-action">
                          <button className="sk-more-button" onClick={() => setRowMenu(rowMenu === item.id ? null : item.id)} aria-label="Borrowing actions">
                            <MoreHorizontal size={16} />
                          </button>
                          {rowMenu === item.id && (
                            <div className="sk-popover sk-row-menu">
                              <button onClick={() => updateBorrowing(item, "Returned")}><Check size={12} /> Mark returned</button>
                              <button onClick={() => notifyAction("view-borrowing", item)}><ClipboardList size={12} /> View details</button>
                              <button onClick={() => notifyAction("contact-borrower", item)}><Mail size={12} /> Contact borrower</button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan="4" className="sk-table-message">No borrowing records found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="sk-table-footer">
              <span>Showing {Math.min(borrowings.length, 6)} of {borrowings.length} records</span>
              <button onClick={() => navigate("borrowings")}>View all <ChevronRight size={12} /></button>
            </div>
          </div>

          <div className="sk-panel sk-clubs-panel">
            <div className="sk-panel-heading">
              <div><Users size={14} /><span>Reading Clubs</span></div>
              <button className="sk-more-button" onClick={() => navigate("reading-clubs")} aria-label="Reading club options"><MoreHorizontal size={17} /></button>
            </div>
            <div className="sk-clubs-content">
              {data.readingClubs?.length ? (
                data.readingClubs.slice(0, 2).map((club, index) => (
                  <button className="sk-club-item" key={club.id} onClick={() => notifyAction("view-reading-club", club)}>
                    <span className={`sk-avatar sk-avatar-${index}`}>{club.initials || club.name?.slice(0, 2)?.toUpperCase() || "RC"}</span>
                    <span><strong>{club.name}</strong><small>{number(club.members)} members</small></span>
                    <ChevronRight size={13} />
                  </button>
                ))
              ) : (
                <div className="sk-no-clubs">
                  <div className="sk-avatar-stack"><span>R</span><span>C</span><span>+</span></div>
                  <p>No active clubs yet</p>
                  <small>Create a club and share reading together</small>
                </div>
              )}
              <button className="sk-create-club" onClick={() => setClubOpen(true)}><Plus size={13} /> Create Club</button>
            </div>
          </div>

          <div className="sk-panel sk-hourly-panel">
            <div className="sk-panel-heading">
              <div><Clock size={14} /><span>Borrowing by Hour</span></div>
              <button className="sk-more-button" onClick={() => notifyAction("hourly-chart-options")} aria-label="Hourly chart options"><MoreHorizontal size={17} /></button>
            </div>
            <div className="sk-hourly-chart">
              {["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => (
                <div className="sk-hour-row" key={day}>
                  <span>{day}</span>
                  <div className="sk-hour-cells">
                    {hourLabels.map((hour) => {
                      const intensity = getHourValue(day, hour);
                      const opacity = intensity ? 0.22 + (intensity / maxHourValue) * 0.78 : 0.08;
                      return <span key={hour} title={`${day} ${hour}: ${intensity} borrowings`} style={{ opacity }} />;
                    })}
                  </div>
                </div>
              ))}
              <div className="sk-hour-axis"><span /><div>{hourLabels.map((hour) => <small key={hour}>{hour}</small>)}</div></div>
            </div>
          </div>
        </section>

        <div className="sk-footer-note">
          <span><ShieldCheck size={12} /> SomeshaKakuma Library Management</span>
          <span>Data is synced from your institution database</span>
        </div>
      </main>

      {quickOpen && (
        <Modal title="Quick Add" onClose={() => setQuickOpen(false)}>
          <form className="sk-form" onSubmit={submitQuickAdd}>
            <label>What would you like to add?</label>
            <div className="sk-type-switch">
              {[["book", "Book", BookPlus], ["member", "Member", UserPlus], ["borrowing", "Borrowing", ClipboardList]].map(([type, label, Icon]) => (
                <button type="button" key={type} className={quickType === type ? "active" : ""} onClick={() => { setQuickType(type); setQuickForm({}); }}>
                  <Icon size={15} />{label}
                </button>
              ))}
            </div>
            {quickType === "book" && <>
              <label>Book title<input required value={quickForm.title || ""} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} placeholder="Enter book title" /></label>
              <label>ISBN<input value={quickForm.isbn || ""} onChange={(e) => setQuickForm({ ...quickForm, isbn: e.target.value })} placeholder="ISBN (optional)" /></label>
              <label>Category<input value={quickForm.category || ""} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })} placeholder="e.g. Fiction" /></label>
              <label>Copies<input type="number" min="1" value={quickForm.copies || 1} onChange={(e) => setQuickForm({ ...quickForm, copies: Number(e.target.value) })} /></label>
            </>}
            {quickType === "member" && <>
              <label>Full name<input required value={quickForm.name || ""} onChange={(e) => setQuickForm({ ...quickForm, name: e.target.value })} placeholder="Member's full name" /></label>
              <label>Email<input type="email" value={quickForm.email || ""} onChange={(e) => setQuickForm({ ...quickForm, email: e.target.value })} placeholder="Email address" /></label>
              <label>Membership number<input value={quickForm.membershipNumber || ""} onChange={(e) => setQuickForm({ ...quickForm, membershipNumber: e.target.value })} placeholder="Membership ID" /></label>
            </>}
            {quickType === "borrowing" && <>
              <label>Book ID<input required value={quickForm.bookId || ""} onChange={(e) => setQuickForm({ ...quickForm, bookId: e.target.value })} placeholder="Book record ID" /></label>
              <label>Member ID<input required value={quickForm.memberId || ""} onChange={(e) => setQuickForm({ ...quickForm, memberId: e.target.value })} placeholder="Member record ID" /></label>
              <label>Due date<input required type="date" value={quickForm.dueDate || ""} onChange={(e) => setQuickForm({ ...quickForm, dueDate: e.target.value })} /></label>
            </>}
            <div className="sk-form-actions">
              <button type="button" className="sk-secondary-button" onClick={() => setQuickOpen(false)}>Cancel</button>
              <button type="submit" className="sk-primary-button" disabled={saving}>{saving ? "Saving..." : "Add record"}</button>
            </div>
          </form>
        </Modal>
      )}

      {clubOpen && (
        <Modal title="Create a reading club" onClose={() => setClubOpen(false)}>
          <form className="sk-form" onSubmit={createClub}>
            <p className="sk-modal-description">Start a space where members can read, discuss books, and learn together.</p>
            <label>Club name<input autoFocus required value={clubName} onChange={(e) => setClubName(e.target.value)} placeholder="e.g. Young Readers Club" /></label>
            <div className="sk-form-actions">
              <button type="button" className="sk-secondary-button" onClick={() => setClubOpen(false)}>Cancel</button>
              <button type="submit" className="sk-primary-button" disabled={saving}>{saving ? "Creating..." : "Create club"}</button>
            </div>
          </form>
        </Modal>
      )}

      {activityOpen && (
        <Modal title="Recent library activity" onClose={() => setActivityOpen(false)} wide>
          <div className="sk-activity-list">
            {data.recentActivity?.length ? data.recentActivity.map((item) => (
              <div className="sk-activity-item" key={item.id}>
                <span className="sk-activity-icon"><Activity size={14} /></span>
                <div><strong>{item.title}</strong><p>{item.description}</p><small>{item.time}</small></div>
              </div>
            )) : <p className="sk-empty-small">There is no recent activity to display.</p>}
          </div>
        </Modal>
      )}

      {toast && <div className="sk-toast"><Check size={14} />{toast}</div>}
      {loading && <div className="sk-loading-indicator"><span /> Syncing library data</div>}
    </div>
  );
}

const styles = `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
.sk-dashboard{--bg:#080909;--panel:#0d0f10;--panel2:#111416;--line:#202426;--muted:#777f83;--text:#f0f2f2;--blue:#a8d8ff;min-height:100vh;background:#1b1d20;color:var(--text);font-family:'DM Sans',Inter,system-ui,sans-serif;font-size:12px;display:flex;padding:20px;box-sizing:border-box;gap:0}
.sk-dashboard *{box-sizing:border-box}.sk-dashboard button,.sk-dashboard input{font:inherit}.sk-dashboard button{color:inherit;cursor:pointer}.sk-sidebar{width:132px;flex:0 0 132px;background:#090b0c;border:1px solid #1d2224;border-radius:13px 0 0 13px;padding:13px 9px 10px;display:flex;flex-direction:column;min-height:calc(100vh - 40px);position:relative;z-index:5}
.sk-brand{height:27px;display:flex;align-items:center;gap:6px;font-size:9px;font-weight:700;white-space:nowrap;letter-spacing:-.2px}.sk-brand-mark{width:14px;height:14px;border-radius:4px;background:#c3e3ff;color:#111a20;display:grid;place-items:center}.sk-brand-mark svg{width:10px}.sk-brand-chevron{color:#777}.sk-sidebar-collapse{display:none;margin-left:auto;border:0;background:none}
.sk-sidebar-search{height:23px;border:1px solid #1e2426;border-radius:5px;margin:12px 0 17px;display:flex;align-items:center;padding:0 5px;gap:4px;color:#596166}.sk-sidebar-search input{min-width:0;width:100%;border:0;outline:0;background:transparent;color:#ddd;font-size:8px}.sk-sidebar-search kbd{font-size:7px;color:#666;border:1px solid #303638;border-radius:3px;padding:1px 3px;white-space:nowrap}
.sk-nav-group{margin-bottom:16px}.sk-nav-label{font-size:7px;color:#555e62;margin:0 0 7px 2px}.sk-nav-item{width:100%;height:23px;display:flex;align-items:center;gap:7px;padding:0 7px;border:0;border-radius:5px;background:transparent;color:#81898d;text-align:left;font-size:8px;margin:2px 0;transition:.18s}.sk-nav-item:hover{background:#151a1c;color:#e7ecee}.sk-nav-item.active{background:#171c1e;color:#f2f5f6;box-shadow:inset 0 0 0 1px #262d30}.sk-nav-item.active svg{color:#d8eaff}.sk-capacity-card{margin-top:auto;background:#101416;border:1px solid #242b2e;border-radius:8px;padding:9px 7px 8px}.sk-capacity-title{font-size:7px;font-weight:700;display:flex;align-items:center;gap:5px}.sk-capacity-title svg{color:#b5e0ff}.sk-capacity-sub{font-size:6px;color:#727b80;margin:4px 0 10px}.sk-capacity-numbers{display:flex;align-items:baseline;gap:3px;white-space:nowrap}.sk-capacity-numbers strong{font-size:9px}.sk-capacity-numbers span{font-size:6px;color:#7e878b}.sk-capacity-numbers b{font-size:7px;margin-left:auto}.sk-progress{height:4px;border-radius:5px;background:#283035;margin:6px 0 9px;overflow:hidden}.sk-progress span{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#a6d9ff,#e3f3ff)}.sk-capacity-card>button{width:100%;height:22px;border:1px solid #687d8d;border-radius:5px;background:linear-gradient(#8199a9,#526a7b);color:white;font-size:7px;font-weight:600}.sk-sidebar-bottom{margin-top:17px}.sk-sidebar-bottom .sk-nav-label{margin-bottom:4px}
.sk-main{flex:1;min-width:0;background:var(--bg);border:1px solid #1e2325;border-left:0;border-radius:0 13px 13px 0;padding:0 10px 11px;overflow:hidden}.sk-topbar{height:48px;border-bottom:1px solid #1d2224;display:flex;align-items:center;justify-content:space-between;padding:0 2px}.sk-breadcrumb{display:flex;align-items:center;gap:8px;color:#778084;font-size:8px}.sk-breadcrumb-slash{color:#3e4649}.sk-breadcrumb strong{color:#e1e5e6;font-weight:500;display:flex;align-items:center;gap:5px}.sk-breadcrumb strong svg{color:#d7eaff}.sk-top-actions{display:flex;align-items:center;gap:8px}.sk-icon-button{width:23px;height:23px;border-radius:6px;border:1px solid #242a2c;background:#111516;display:grid;place-items:center;color:#b6bec1;position:relative}.sk-icon-button:hover,.sk-more-button:hover{background:#202729;color:#fff}.sk-notification-button i{position:absolute;width:4px;height:4px;border-radius:50%;background:#a8d8ff;right:4px;top:4px}.sk-quick-add{height:23px;padding:0 9px;border:1px solid #343b3e;border-radius:6px;background:#171b1d;display:flex;align-items:center;gap:5px;font-size:8px;font-weight:600}.sk-quick-add:hover{border-color:#91b9d5;background:#1d2529}.sk-welcome-row{display:flex;align-items:center;justify-content:space-between;padding:13px 2px 11px}.sk-welcome-row h1{font-size:13px;letter-spacing:-.35px;margin:0;font-weight:600}.sk-mobile-subtitle{display:none}.sk-welcome-actions{display:flex;gap:7px}.sk-date-button,.sk-view-activity{height:22px;border-radius:5px;border:1px solid #252c2f;background:#121617;padding:0 8px;display:flex;align-items:center;gap:5px;color:#b6bec2;font-size:8px}.sk-view-activity{background:#d4eaff;color:#16212a;border-color:#d4eaff;font-weight:600}.sk-view-activity:hover{background:#fff}
.sk-section{margin-bottom:10px}.sk-section-heading{height:19px;display:flex;align-items:center;justify-content:space-between;padding:0 2px;font-size:8px;font-weight:600}.sk-more-button{border:0;background:transparent;color:#a4abad;width:20px;height:20px;display:grid;place-items:center;border-radius:4px;padding:0}.sk-metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.sk-metric{height:65px;border:1px solid #252b2d;background:linear-gradient(120deg,#111516,#0d1011);border-radius:8px;padding:9px 10px;min-width:0}.sk-metric-heading{display:flex;align-items:center;gap:6px;color:#cbd0d2;font-size:7px}.sk-metric-icon{width:13px;height:13px;border:1px solid #293135;border-radius:3px;display:grid;place-items:center;color:#c6d4de}.sk-metric-bottom{display:flex;align-items:flex-end;justify-content:space-between;margin-top:7px}.sk-metric-value{font-size:17px;line-height:18px;letter-spacing:-.7px;font-weight:500;color:#f4f6f6}.sk-muted{color:#677176}.sk-small{font-size:6px;margin-top:2px}.sk-change{display:inline-flex;align-items:center;gap:1px;padding:2px 4px;border-radius:4px;font-size:7px;white-space:nowrap}.sk-change.positive{color:#9ee5a8;background:#13271a}.sk-change.negative{color:#ff9a9a;background:#2a1719}
.sk-middle-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:9px}.sk-panel{background:var(--panel);border:1px solid #22282a;border-radius:8px;min-width:0;overflow:visible}.sk-panel-heading{height:29px;padding:0 9px;display:flex;align-items:center;justify-content:space-between}.sk-panel-heading>div:first-child{display:flex;align-items:center;gap:7px;font-size:8px;font-weight:500}.sk-panel-heading>div:first-child svg{color:#c9d7df}.sk-capacity-panel,.sk-distribution-panel{height:158px;overflow:hidden}.sk-gauge-area{height:126px;position:relative;display:flex;justify-content:center;align-items:flex-end;padding-bottom:0}.sk-gauge-labels{position:absolute;inset:8px 12px auto;display:flex;justify-content:space-between;color:#646e72;font-size:6px}.sk-gauge{width:145px;height:104px;position:relative;overflow:hidden}.sk-gauge-track,.sk-gauge-fill{position:absolute;width:145px;height:145px;border-radius:50%;top:0;left:0;border:9px solid #242b30;border-bottom-color:transparent;transform:rotate(-135deg)}.sk-gauge-track{border-color:#272e32;border-bottom-color:transparent}.sk-gauge-fill{border:0;background:conic-gradient(from 135deg,#a8d8ff 0 calc(var(--gauge-value)*.75),transparent calc(var(--gauge-value)*.75) 75%,transparent 75% 100%);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 9px),#000 calc(100% - 8px));mask:radial-gradient(farthest-side,transparent calc(100% - 9px),#000 calc(100% - 8px));filter:drop-shadow(0 0 4px #9bd3ff66);transform:none}.sk-gauge-inner{position:absolute;inset:35px 0 auto;text-align:center;display:flex;flex-direction:column;align-items:center}.sk-gauge-inner strong{font-size:19px;letter-spacing:-.7px}.sk-gauge-inner span{font-size:7px;color:#e0e5e7;margin-top:2px}.sk-gauge-inner small{font-size:6px;color:#747d81;margin-top:3px}
.sk-distribution-content{padding:10px 10px 0}.sk-distribution-bars{display:flex;flex-direction:column;gap:9px}.sk-distribution-row{display:grid;grid-template-columns:82px 1fr 28px;align-items:center;gap:7px;font-size:7px;color:#9ca5a9}.sk-distribution-row b{text-align:right;color:#9ca5a9;font-size:7px;font-weight:500}.sk-bar-track{height:12px;background:#171c1e;border-radius:3px;overflow:hidden}.sk-bar-fill{height:100%;border-radius:3px;min-width:0}.sk-distribution-row:first-child .sk-bar-fill{box-shadow:0 0 9px #9bd8ff33}.sk-distribution-footer{display:flex;justify-content:space-between;margin:9px 25px 0 89px;color:#5c666b;font-size:6px}
.sk-bottom-grid{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(120px,.75fr) minmax(150px,1fr);gap:8px;align-items:stretch}.sk-bottom-grid .sk-panel{height:151px;overflow:visible}.sk-borrowing-heading{height:31px}.sk-table-tools{display:flex;align-items:center;gap:6px}.sk-table-search{height:19px;width:78px;border:1px solid #242b2d;border-radius:4px;display:flex;align-items:center;padding:0 5px;gap:4px;color:#737d81}.sk-table-search input{min-width:0;width:100%;border:0;outline:0;background:transparent;color:#ddd;font-size:7px}.sk-table-search button{border:0;background:none;padding:0;display:grid}.sk-filter-button{height:19px;padding:0 6px;border:1px solid #30383b;border-radius:4px;background:#151a1c;display:flex;align-items:center;gap:4px;font-size:7px}.sk-filter-button.selected{border-color:#8db9d7;color:#b9e1ff}.sk-table-wrap{overflow-x:auto}.sk-table{width:100%;border-collapse:collapse;text-align:left;white-space:nowrap}.sk-table th{font-size:6px;font-weight:500;color:#697378;padding:4px 7px;border-bottom:1px solid #202729}.sk-table td{font-size:7px;padding:5px 7px;border-bottom:1px solid #171d1f;color:#b9c0c2}.sk-table tbody tr:last-child td{border-bottom:0}.sk-id-cell{color:#899397!important;font-variant-numeric:tabular-nums}.sk-book-cell strong{display:block;font-weight:500;color:#d8dddf;font-size:7px}.sk-book-cell small{display:block;color:#697378;font-size:6px;margin-top:2px}.sk-status{display:inline-block;border-radius:4px;padding:2px 5px;font-size:6px}.sk-status-borrowed{background:#17301f;color:#a3e8ae}.sk-status-overdue{background:#321a1d;color:#ff9a9a}.sk-status-returned{background:#1c2931;color:#a8d8ff}.sk-status-reserved{background:#302819;color:#e9c68a}.sk-row-action{position:relative}.sk-table-message{text-align:center!important;color:#737d81!important;padding:19px 5px!important}.sk-table-footer{height:22px;border-top:1px solid #1d2426;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:#626d71;font-size:6px}.sk-table-footer button{display:flex;align-items:center;gap:3px;border:0;background:none;color:#b6dafa;font-size:7px}
.sk-clubs-content{padding:7px 9px;display:flex;flex-direction:column;align-items:center}.sk-no-clubs{text-align:center;padding:3px 0 6px}.sk-avatar-stack{display:flex;justify-content:center;padding-left:10px;margin-bottom:5px}.sk-avatar-stack span{width:19px;height:19px;border-radius:50%;border:2px solid #0d0f10;background:#27343a;color:#d9efff;display:grid;place-items:center;margin-left:-5px;font-size:7px}.sk-no-clubs p{font-size:7px;margin:3px 0;color:#d3d9db}.sk-no-clubs small{font-size:6px;color:#737d81}.sk-create-club{height:21px;border:1px solid #31393c;border-radius:5px;background:#151a1c;padding:0 9px;display:flex;align-items:center;gap:4px;font-size:7px;color:#dce2e4}.sk-create-club:hover{border-color:#9bcdf0}.sk-club-item{width:100%;display:flex;align-items:center;gap:6px;padding:5px 2px;border:0;background:transparent;text-align:left}.sk-club-item>span:nth-child(2){display:flex;flex-direction:column;gap:2px;flex:1}.sk-club-item strong{font-size:7px;font-weight:500}.sk-club-item small{font-size:6px;color:#7b8589}.sk-club-item>svg{color:#697479}.sk-avatar{width:21px;height:21px;border-radius:50%;background:#324451;color:#cde9ff;display:grid;place-items:center;font-size:7px}.sk-avatar-1{background:#3a3430;color:#f0d6b7}
.sk-hourly-chart{padding:8px 9px 0}.sk-hour-row{display:grid;grid-template-columns:20px 1fr;align-items:center;gap:5px;margin-bottom:4px}.sk-hour-row>span{font-size:6px;color:#697378}.sk-hour-cells{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}.sk-hour-cells span{height:12px;background:#a8d8ff;border-radius:1px}.sk-hour-axis{display:grid;grid-template-columns:20px 1fr;gap:5px;margin-top:5px}.sk-hour-axis>div{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}.sk-hour-axis small{font-size:5px;color:#657075;text-align:center;white-space:nowrap}
.sk-footer-note{display:flex;justify-content:space-between;padding:10px 2px 0;color:#525d61;font-size:6px}.sk-footer-note span:first-child{display:flex;align-items:center;gap:4px}
.sk-popover-wrap{position:relative}.sk-popover{position:absolute;z-index:30;right:0;top:calc(100% + 6px);width:165px;padding:6px;background:#171c1e;border:1px solid #30383b;border-radius:7px;box-shadow:0 12px 35px #0009}.sk-popover button{width:100%;height:26px;border:0;border-radius:4px;background:transparent;display:flex;align-items:center;justify-content:space-between;padding:0 7px;text-align:left;color:#c6ced1;font-size:8px}.sk-popover button:hover{background:#252d30}.sk-range-menu{width:125px}.sk-notifications{width:230px}.sk-popover-title{padding:5px 7px 8px;font-size:9px;font-weight:600;border-bottom:1px solid #2a3134}.sk-notification{display:flex;gap:8px;padding:9px 6px;border-bottom:1px solid #252c2e}.sk-notification-dot{width:5px;height:5px;border-radius:50%;background:#a8d8ff;margin-top:4px;flex:none}.sk-notification strong{font-size:8px}.sk-notification p{font-size:7px;color:#8b969a;margin:3px 0}.sk-notification small{font-size:6px;color:#697378}.sk-empty-small{font-size:8px;color:#8a9498;padding:9px}.sk-filter-menu{width:115px}.sk-row-menu{width:130px;top:0;right:20px}.sk-row-menu button{justify-content:flex-start;gap:7px}
.sk-error{display:flex;align-items:center;gap:8px;background:#291719;border:1px solid #573034;border-radius:6px;padding:8px 10px;margin:0 0 10px;color:#ffb6b6;font-size:8px}.sk-error button{margin-left:auto;border:1px solid #75484b;border-radius:4px;background:#3b2023;padding:4px 7px;display:flex;align-items:center;gap:4px;font-size:7px}.sk-loading-indicator{position:fixed;bottom:13px;right:15px;z-index:40;background:#171d20;border:1px solid #343d41;border-radius:20px;padding:6px 10px;color:#aab8be;font-size:8px;display:flex;align-items:center;gap:7px;box-shadow:0 5px 20px #0006}.sk-loading-indicator span{width:6px;height:6px;border-radius:50%;background:#a8d8ff;animation:sk-pulse 1s infinite alternate}@keyframes sk-pulse{to{opacity:.25}}
.sk-modal-backdrop{position:fixed;inset:0;z-index:60;background:#000a;display:grid;place-items:center;padding:18px;backdrop-filter:blur(4px)}.sk-modal{width:min(420px,100%);background:#111617;border:1px solid #303a3e;border-radius:12px;box-shadow:0 20px 70px #000b;padding:16px}.sk-modal-wide{width:min(560px,100%)}.sk-modal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:15px}.sk-modal-head h3{font-size:13px;margin:0;font-weight:600}.sk-form{display:flex;flex-direction:column;gap:11px}.sk-form label{display:flex;flex-direction:column;gap:5px;font-size:8px;color:#aab4b8}.sk-form input{height:34px;width:100%;background:#0b1011;border:1px solid #303a3d;border-radius:6px;padding:0 9px;color:#edf2f4;outline:none;font-size:9px}.sk-form input:focus{border-color:#8ebbd9;box-shadow:0 0 0 2px #8ebbd922}.sk-type-switch{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.sk-type-switch button{height:34px;border:1px solid #30383b;border-radius:6px;background:#171d1f;display:flex;align-items:center;justify-content:center;gap:6px;font-size:8px;color:#aeb8bc}.sk-type-switch button.active{border-color:#8bb9d8;background:#1b2a33;color:#c4e6ff}.sk-form-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:5px}.sk-primary-button,.sk-secondary-button{height:31px;border-radius:6px;padding:0 13px;font-size:8px;font-weight:600}.sk-primary-button{background:#c7e5fb;color:#14212a!important;border:1px solid #c7e5fb}.sk-primary-button:disabled{opacity:.5;cursor:wait}.sk-secondary-button{background:#1a2022;border:1px solid #343d40;color:#c3cccf}.sk-modal-description{font-size:8px;color:#8d999d;margin:0 0 3px}.sk-activity-list{max-height:55vh;overflow:auto}.sk-activity-item{display:flex;gap:10px;padding:10px 2px;border-bottom:1px solid #252d30}.sk-activity-icon{width:26px;height:26px;border-radius:7px;background:#1b2930;color:#b7ddf8;display:grid;place-items:center;flex:none}.sk-activity-item strong{font-size:9px}.sk-activity-item p{font-size:8px;color:#9ba6aa;margin:3px 0}.sk-activity-item small{font-size:7px;color:#657176}.sk-toast{position:fixed;bottom:17px;left:50%;transform:translateX(-50%);z-index:80;background:#d5edff;color:#14222b;border-radius:7px;padding:9px 13px;box-shadow:0 8px 25px #0008;display:flex;align-items:center;gap:7px;font-size:8px;font-weight:600;max-width:90vw}.sk-mobile-menu{display:none;border:0;background:transparent;padding:0;color:#d6e0e4}
@media(min-width:1200px){.sk-dashboard{padding:32px 5vw}.sk-sidebar{width:180px;flex-basis:180px;padding:16px 12px}.sk-main{padding:0 14px 14px}.sk-brand{font-size:11px}.sk-nav-item{height:28px;font-size:9px}.sk-nav-label{font-size:8px}.sk-metric{height:76px;padding:11px 13px}.sk-metric-value{font-size:20px}.sk-capacity-panel,.sk-distribution-panel{height:185px}.sk-gauge-area{height:153px}.sk-gauge{transform:scale(1.12);transform-origin:bottom center}.sk-bottom-grid .sk-panel{height:175px}.sk-table td{padding:7px}.sk-hour-cells span{height:15px}}
@media(max-width:760px){.sk-dashboard{padding:0;min-height:100vh;background:var(--bg)}.sk-sidebar{position:fixed;left:0;top:0;bottom:0;height:100vh;min-height:0;width:235px;transform:translateX(-105%);transition:transform .22s ease;border-radius:0 12px 12px 0;padding:16px 13px}.sk-sidebar.open{transform:translateX(0)}.sk-sidebar-collapse{display:grid;place-items:center}.sk-brand{font-size:12px}.sk-nav-item{height:34px;font-size:10px}.sk-nav-label{font-size:8px}.sk-sidebar-search{height:30px}.sk-sidebar-search input{font-size:10px}.sk-capacity-card{padding:12px}.sk-capacity-title{font-size:8px}.sk-capacity-sub,.sk-capacity-numbers span{font-size:7px}.sk-capacity-numbers strong{font-size:12px}.sk-capacity-card>button{height:29px;font-size:9px}.sk-mobile-scrim{position:fixed;inset:0;background:#0009;border:0;z-index:4}.sk-main{border:0;border-radius:0;padding:0 13px 20px}.sk-topbar{height:52px}.sk-mobile-menu{display:grid;place-items:center}.sk-breadcrumb{gap:7px;font-size:9px}.sk-top-actions{gap:6px}.sk-welcome-row{align-items:flex-start;gap:10px;padding:17px 1px 13px}.sk-welcome-row h1{font-size:16px}.sk-mobile-subtitle{display:block;color:#727d81;font-size:8px;margin:5px 0 0}.sk-welcome-actions{flex-wrap:wrap;justify-content:flex-end}.sk-date-button,.sk-view-activity{font-size:7px;padding:0 6px;height:25px}.sk-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.sk-metric{height:76px;padding:10px}.sk-metric-heading{font-size:8px}.sk-metric-value{font-size:20px;line-height:21px}.sk-small{font-size:7px}.sk-change{font-size:7px}.sk-middle-grid{grid-template-columns:1fr;gap:8px}.sk-capacity-panel,.sk-distribution-panel{height:180px}.sk-gauge-area{height:148px}.sk-gauge{transform:scale(1.08);transform-origin:bottom center}.sk-distribution-content{padding:13px 12px}.sk-distribution-bars{gap:11px}.sk-distribution-row{grid-template-columns:100px 1fr 34px;font-size:8px}.sk-distribution-row b{font-size:8px}.sk-bar-track{height:14px}.sk-distribution-footer{margin-left:107px}.sk-bottom-grid{grid-template-columns:1fr;gap:8px}.sk-bottom-grid .sk-panel{height:auto;min-height:150px}.sk-borrowing-panel{min-height:190px!important}.sk-table th{font-size:7px}.sk-table td{font-size:8px;padding:7px}.sk-book-cell strong{font-size:8px}.sk-book-cell small{font-size:7px}.sk-status{font-size:7px}.sk-clubs-panel{min-height:145px!important}.sk-clubs-content{padding:12px}.sk-no-clubs p{font-size:8px}.sk-no-clubs small{font-size:7px}.sk-create-club{height:25px;font-size:8px}.sk-hourly-panel{min-height:150px!important}.sk-hourly-chart{padding:12px 14px}.sk-hour-row{margin-bottom:6px}.sk-hour-cells span{height:15px}.sk-hour-row>span{font-size:7px}.sk-hour-axis small{font-size:6px}.sk-footer-note{font-size:6px;gap:10px}.sk-footer-note span:last-child{text-align:right}.sk-table-search{width:100px;height:23px}.sk-filter-button{height:23px;font-size:8px}.sk-borrowing-heading{height:39px}.sk-quick-add{height:25px}.sk-icon-button{height:25px;width:25px}}
@media(max-width:390px){.sk-welcome-row{flex-direction:column}.sk-welcome-actions{width:100%;justify-content:flex-start}.sk-top-actions{gap:4px}.sk-breadcrumb{font-size:8px}.sk-quick-add{padding:0 6px}.sk-table-search{width:83px}.sk-distribution-row{grid-template-columns:85px 1fr 30px}}
@media(min-width:761px){.sk-sidebar{width:190px;flex-basis:190px}.sk-brand{height:34px;font-size:13px}.sk-nav-label{font-size:10px}.sk-nav-item{height:32px;font-size:12px}.sk-sidebar-search{height:30px}.sk-sidebar-search input{font-size:12px}.sk-sidebar-search kbd{font-size:10px}.sk-capacity-title{font-size:10px}.sk-capacity-sub{font-size:9px}.sk-capacity-numbers strong{font-size:15px}.sk-capacity-numbers span{font-size:10px}.sk-capacity-numbers b{font-size:10px}.sk-capacity-card>button{height:30px;font-size:10px}.sk-breadcrumb{font-size:11px}.sk-quick-add{height:30px;font-size:11px}.sk-icon-button{width:30px;height:30px}.sk-welcome-row h1{font-size:19px}.sk-date-button,.sk-view-activity{height:29px;font-size:10px}.sk-section-heading{font-size:11px}.sk-metric-heading{font-size:10px}.sk-metric-value{font-size:22px;line-height:24px}.sk-small{font-size:9px}.sk-change{font-size:9px}.sk-panel-heading>div:first-child{font-size:10px}.sk-gauge-labels{font-size:9px}.sk-gauge-inner span{font-size:9px}.sk-gauge-inner small{font-size:8px}.sk-distribution-row,.sk-distribution-row b{font-size:9px}.sk-distribution-footer{font-size:8px}.sk-table th,.sk-table td{font-size:9px}.sk-book-cell strong{font-size:9px}.sk-book-cell small{font-size:8px}.sk-status{font-size:8px}.sk-table-footer,.sk-table-footer button{font-size:8px}.sk-no-clubs p,.sk-create-club{font-size:9px}.sk-no-clubs small{font-size:8px}.sk-hour-row>span{font-size:8px}.sk-hour-axis small{font-size:7px}.sk-footer-note{font-size:8px}}
@media(max-width:760px){.sk-nav-label{font-size:10px}.sk-nav-item{font-size:12px}.sk-capacity-title{font-size:10px}.sk-capacity-sub,.sk-capacity-numbers span{font-size:9px}.sk-capacity-card>button{font-size:10px}.sk-breadcrumb{font-size:10px}.sk-mobile-subtitle{font-size:10px}.sk-date-button,.sk-view-activity{font-size:9px}.sk-metric-heading{font-size:9px}.sk-small,.sk-change{font-size:9px}.sk-panel-heading>div:first-child{font-size:10px}.sk-gauge-labels{font-size:8px}.sk-gauge-inner span{font-size:9px}.sk-gauge-inner small{font-size:8px}.sk-distribution-row,.sk-distribution-row b{font-size:9px}.sk-distribution-footer{font-size:8px}.sk-table th,.sk-table td{font-size:9px}.sk-book-cell strong{font-size:9px}.sk-book-cell small{font-size:8px}.sk-status{font-size:8px}.sk-table-footer,.sk-table-footer button{font-size:8px}.sk-no-clubs p,.sk-create-club{font-size:9px}.sk-no-clubs small{font-size:8px}.sk-hour-row>span{font-size:8px}.sk-hour-axis small{font-size:7px}.sk-footer-note{font-size:8px}}
`;
