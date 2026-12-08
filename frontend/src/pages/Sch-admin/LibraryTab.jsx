import { useState, useEffect, useCallback, useRef } from 'react';
import {
  BookOpen, RefreshCw, Search, AlertCircle, Plus, Trash2, Edit,
  Download, X, CheckCircle2, Clock, ChevronRight, FileText,
  Upload, ExternalLink, XCircle, DollarSign, Library,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

/* =========================================================
   MAIN COMPONENT
   ========================================================= */
export default function LibraryTab() {
  const [subTab, setSubTab] = useState('overview');
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await secureFetch('/api/librarian/dashboard');
      if (!res.ok) throw new Error('Failed to load library overview.');
      setDashboard(await res.json());
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const subTabs = [
    { id: 'overview',     label: 'Overview' },
    { id: 'catalog',      label: 'Catalog' },
    { id: 'borrowings',   label: 'Borrowings' },
    { id: 'reservations', label: 'Reservations' },
    { id: 'members',      label: 'Members' },
    { id: 'fines',        label: 'Fines' },
    { id: 'digital',      label: 'Digital Library' },
    { id: 'reports',      label: 'Reports' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="sa-card" style={{ paddingBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="sa-card-title" style={{ margin: 0 }}>Library</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--sa-muted)' }}>
              Oversight of the school library — catalog, borrowings, fines, digital resources.
            </p>
          </div>
          <button className="sa-btn secondary" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> {loading ? '…' : 'Refresh'}
          </button>
        </div>
        <div className="acad-sub-tabs" style={{ marginTop: 16, marginBottom: 0 }}>
          {subTabs.map(t => (
            <button
              key={t.id}
              className={`acad-sub-tab ${subTab === t.id ? 'active' : ''}`}
              onClick={() => setSubTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="sa-alert"><AlertCircle size={14} /> {error}</div>}

      {subTab === 'overview' && <Overview dashboard={dashboard} loading={loading} />}
      {subTab === 'catalog' && <Catalog onChanged={load} />}
      {subTab === 'borrowings' && <Borrowings onChanged={load} />}
      {subTab === 'reservations' && <Reservations onChanged={load} />}
      {subTab === 'members' && <Members />}
      {subTab === 'fines' && <Fines onChanged={load} />}
      {subTab === 'digital' && <DigitalBooks />}
      {subTab === 'reports' && <Reports />}
    </div>
  );
}

/* =========================================================
   KPI + OVERVIEW
   ========================================================= */
function KPI({ label, value, sub, accent }) {
  return (
    <div className="sa-card" style={{ borderLeft: `4px solid ${accent}`, padding: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sa-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, margin: '6px 0 2px' }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--sa-muted)' }}>{sub}</div>
    </div>
  );
}

function Overview({ dashboard, loading }) {
  if (loading && !dashboard) return <div className="sa-card"><div className="sa-empty">Loading…</div></div>;
  if (!dashboard) return <div className="sa-card"><div className="sa-empty">No data available.</div></div>;

  const s = dashboard.stats || {};
  const fmt = (n) => Number(n || 0).toLocaleString();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
        <KPI label="Total copies" value={fmt(s.totalBooks)} sub={`${fmt(s.digitalBooks)} digital`} accent="#4f46e5" />
        <KPI label="Active borrows" value={fmt(s.activeBorrowings)} sub={`${fmt(s.overdueBorrowings)} overdue`} accent={s.overdueBorrowings > 0 ? '#ef4444' : '#10b981'} />
        <KPI label="Reservations" value={fmt(s.pendingReservations)} sub="Pending" accent="#f59e0b" />
        <KPI label="Outstanding fines" value={`KES ${fmt(s.outstandingFines)}`} sub={`${fmt(s.finesCount)} fines`} accent="#ef4444" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="sa-card">
          <h3 className="sa-card-title">Recent borrowings</h3>
          {(!dashboard.recentBorrowings || dashboard.recentBorrowings.length === 0) ? (
            <div className="sa-empty">No borrowings yet.</div>
          ) : (
            <table className="sa-table">
              <thead><tr><th>Book</th><th>Member</th><th>Status</th><th>Due</th></tr></thead>
              <tbody>
                {dashboard.recentBorrowings.map(b => (
                  <tr key={b.id}>
                    <td>{b.bookTitle}</td>
                    <td>{b.memberName}</td>
                    <td>
                      <span className={`sa-badge ${b.status === 'Returned' ? 'success' : b.status === 'Overdue' ? 'danger' : 'neutral'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--sa-muted)' }}>
                      {b.dueDate ? new Date(b.dueDate).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="sa-card">
          <h3 className="sa-card-title">Category distribution</h3>
          {(!dashboard.distribution || dashboard.distribution.length === 0) ? (
            <div className="sa-empty">No categories yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {dashboard.distribution.map((d, i) => {
                const max = Math.max(...dashboard.distribution.map(x => x.value));
                return (
                  <div key={i}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span>{d.name}</span>
                      <b>{d.value}</b>
                    </div>
                    <div style={{ height: 6, background: 'var(--sa-bg)', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${max > 0 ? (d.value / max) * 100 : 0}%`, background: '#4f46e5' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   CATALOG
   ========================================================= */
function Catalog({ onChanged }) {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      const res = await secureFetch(`/api/librarian/books?${params.toString()}`);
      if (res.ok) setBooks(await res.json());
    } finally { setLoading(false); }
  }, [q, category]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const categories = [...new Set(books.map(b => b.category).filter(Boolean))].sort();

  const remove = async (id, title) => {
    if (!window.confirm(`Remove "${title}" from the catalog?`)) return;
    const res = await secureFetch(`/api/librarian/books/${id}`, { method: 'DELETE' });
    if (res.ok) { await load(); onChanged?.(); }
    else alert((await res.json()).message || 'Failed to remove.');
  };

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <div>
          <h3 className="sa-card-title">Book Catalog</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--sa-muted)' }}>
            {books.length} title{books.length === 1 ? '' : 's'}
          </p>
        </div>
        <button className="sa-btn primary" onClick={() => setEditing({ _mode: 'new' })}>
          <Plus size={14} /> Add Book
        </button>
      </div>

      <div className="sa-filters" style={{ marginBottom: 14 }}>
        <div className="sa-search-box">
          <Search size={14} />
          <input placeholder="Search title, author, ISBN, barcode…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Title</th><th>Author</th><th>Category</th>
              <th>Copies</th><th>Available</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan="6" className="sa-empty">Loading…</td></tr>}
            {!loading && books.length === 0 && <tr><td colSpan="6" className="sa-empty">No books found.</td></tr>}
            {books.map(b => (
              <tr key={b._id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {b.coverUrl ? (
                      <img src={b.coverUrl} alt="" style={{ width: 28, height: 40, objectFit: 'cover', borderRadius: 4 }} />
                    ) : (
                      <div style={{ width: 28, height: 40, background: 'var(--sa-bg)', borderRadius: 4, display: 'grid', placeItems: 'center' }}>
                        <BookOpen size={14} />
                      </div>
                    )}
                    <div>
                      <b>{b.title}</b>
                      {b.isDigital && <span className="sa-badge success" style={{ marginLeft: 6, fontSize: 9 }}>Digital</span>}
                    </div>
                  </div>
                </td>
                <td>{b.author}</td>
                <td>{b.category}</td>
                <td>{b.totalCopies}</td>
                <td>
                  <span className={`sa-badge ${b.availableCopies > 0 ? 'success' : 'danger'}`}>
                    {b.availableCopies}/{b.totalCopies}
                  </span>
                </td>
                <td>
                  <div className="sa-actions">
                    <button className="sa-icon-btn" title="View" onClick={() => setViewing(b._id)}><ChevronRight size={14} /></button>
                    <button className="sa-icon-btn" title="Edit" onClick={() => setEditing(b)}><Edit size={14} color="#4f46e5" /></button>
                    <button className="sa-icon-btn" title="Remove" onClick={() => remove(b._id, b.title)}><Trash2 size={14} color="#ef4444" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <BookFormModal
          book={editing._mode === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load(); onChanged?.(); }}
        />
      )}
      {viewing && <BookDetailModal bookId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

/* =========================================================
   BOOK FORM MODAL
   ========================================================= */
function BookFormModal({ book, onClose, onSaved }) {
  const isNew = !book;
  const [form, setForm] = useState({
    title: book?.title || '',
    author: book?.author || '',
    isbn: book?.isbn || '',
    category: book?.category || 'General',
    totalCopies: book?.totalCopies || 1,
    description: book?.description || '',
    publisher: book?.publisher || '',
    publishedYear: book?.publishedYear || '',
    language: book?.language || 'English',
    coverUrl: book?.coverUrl || '',
    shelfLocation: book?.shelfLocation || '',
    barcode: book?.barcode || '',
    tags: (book?.tags || []).join(', '),
    isDigital: book?.isDigital || false,
    digitalFileUrl: book?.digitalFileUrl || '',
    digitalFileType: book?.digitalFileType || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef(null);

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true); setError('');
    try {
      const fd = new FormData();
      fd.append('context', 'BOOK_COVER');
      fd.append('file', file);
      const res = await secureFetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Cover upload failed.');
      setForm(f => ({ ...f, coverUrl: data.url }));
    } catch (err) { setError(err.message); }
    finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const save = async () => {
    setSaving(true); setError('');
    try {
      const payload = {
        ...form,
        totalCopies: Number(form.totalCopies) || 1,
        publishedYear: form.publishedYear ? Number(form.publishedYear) : null,
        tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
      };
      const url = isNew ? '/api/librarian/books' : `/api/librarian/books/${book._id}`;
      const method = isNew ? 'POST' : 'PATCH';
      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Save failed.');
      onSaved();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
        <div className="sa-modal-header">
          <h2>{isNew ? 'Add Book' : 'Edit Book'}</h2>
          <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        {error && <div className="sa-alert">{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', gap: 16, marginBottom: 14 }}>
          <div style={{
            width: 100, height: 140, borderRadius: 10, border: '2px dashed var(--sa-border)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            background: 'var(--sa-bg)', overflow: 'hidden', position: 'relative',
          }}>
            {form.coverUrl ? (
              <img src={form.coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <BookOpen size={26} color="var(--sa-muted)" />
            )}
            <label style={{
              position: 'absolute', bottom: 4, right: 4, padding: '3px 8px', borderRadius: 6,
              background: 'var(--sa-primary)', color: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 700,
              display: 'flex', alignItems: 'center', gap: 4,
            }}>
              <Upload size={10} /> {uploadingCover ? '…' : form.coverUrl ? 'Change' : 'Upload'}
              <input ref={coverInputRef} type="file" accept="image/*" onChange={handleCoverUpload} hidden />
            </label>
          </div>

          <div>
            <div className="sa-form-group">
              <label>Title *</label>
              <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="sa-form-group"><label>Author</label><input value={form.author} onChange={e => setForm({ ...form, author: e.target.value })} /></div>
              <div className="sa-form-group"><label>ISBN</label><input value={form.isbn} onChange={e => setForm({ ...form, isbn: e.target.value })} /></div>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sa-form-group"><label>Category</label><input value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} /></div>
          <div className="sa-form-group"><label>Total copies</label><input type="number" min="0" value={form.totalCopies} onChange={e => setForm({ ...form, totalCopies: e.target.value })} /></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sa-form-group"><label>Publisher</label><input value={form.publisher} onChange={e => setForm({ ...form, publisher: e.target.value })} /></div>
          <div className="sa-form-group"><label>Year</label><input type="number" value={form.publishedYear} onChange={e => setForm({ ...form, publishedYear: e.target.value })} /></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sa-form-group"><label>Shelf location</label><input value={form.shelfLocation} onChange={e => setForm({ ...form, shelfLocation: e.target.value })} /></div>
          <div className="sa-form-group"><label>Barcode</label><input value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })} /></div>
        </div>
        <div className="sa-form-group">
          <label>Description</label>
          <textarea
            rows={3} value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
            style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }}
          />
        </div>
        <div className="sa-form-group"><label>Tags (comma separated)</label><input value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} /></div>

        <div style={{ padding: 12, background: 'var(--sa-bg)', borderRadius: 10, marginBottom: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={form.isDigital} onChange={e => setForm({ ...form, isDigital: e.target.checked })} />
            <b>Digital resource</b> — available for download by students &amp; staff
          </label>
          {form.isDigital && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
              <div className="sa-form-group"><label>File URL</label><input value={form.digitalFileUrl} onChange={e => setForm({ ...form, digitalFileUrl: e.target.value })} /></div>
              <div className="sa-form-group"><label>File type</label><input value={form.digitalFileType} onChange={e => setForm({ ...form, digitalFileType: e.target.value })} placeholder="pdf / epub / mp4" /></div>
            </div>
          )}
        </div>

        <div className="sa-modal-footer">
          <button className="sa-btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="sa-btn primary" onClick={save} disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   BOOK DETAIL MODAL
   ========================================================= */
function BookDetailModal({ bookId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const res = await secureFetch(`/api/librarian/books/${bookId}`);
      if (!res.ok) { setError('Failed to load book.'); return; }
      setData(await res.json());
    })();
  }, [bookId]);

  const b = data?.book;
  const history = data?.history || [];

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
        <div className="sa-modal-header">
          <h2>{b?.title || 'Book'}</h2>
          <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        {error && <div className="sa-alert">{error}</div>}
        {!data && !error && <div className="sa-empty">Loading…</div>}
        {b && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 16, marginBottom: 18 }}>
              <div style={{ width: 130, height: 180, borderRadius: 10, background: 'var(--sa-bg)', overflow: 'hidden' }}>
                {b.coverUrl ? (
                  <img src={b.coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                    <BookOpen size={32} color="var(--sa-muted)" />
                  </div>
                )}
              </div>
              <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                <div><b>Author:</b> {b.author}</div>
                {b.isbn && <div><b>ISBN:</b> {b.isbn}</div>}
                <div><b>Category:</b> {b.category}</div>
                {b.publisher && <div><b>Publisher:</b> {b.publisher} {b.publishedYear ? `(${b.publishedYear})` : ''}</div>}
                {b.shelfLocation && <div><b>Shelf:</b> {b.shelfLocation}</div>}
                <div><b>Copies:</b> {b.availableCopies} / {b.totalCopies} available</div>
                {b.isDigital && b.digitalFileUrl && (
                  <div>
                    <b>Digital:</b> <a href={b.digitalFileUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}><ExternalLink size={12} style={{ verticalAlign: 'middle' }} /> Open file</a>
                  </div>
                )}
              </div>
            </div>

            <h3 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8, paddingBottom: 6, borderBottom: '1px solid var(--sa-border)' }}>
              Borrowing history ({history.length})
            </h3>
            {history.length === 0 ? (
              <div className="sa-empty" style={{ padding: 20 }}>No borrowing history yet.</div>
            ) : (
              <div className="sa-table-wrapper">
                <table className="sa-table">
                  <thead><tr><th>Member</th><th>Borrowed</th><th>Due</th><th>Returned</th><th>Status</th><th>Fine</th></tr></thead>
                  <tbody>
                    {history.map(h => (
                      <tr key={h._id}>
                        <td>{h.userId?.name || '—'}</td>
                        <td style={{ fontSize: 11 }}>{new Date(h.borrowDate).toLocaleDateString()}</td>
                        <td style={{ fontSize: 11 }}>{new Date(h.dueDate).toLocaleDateString()}</td>
                        <td style={{ fontSize: 11 }}>{h.returnDate ? new Date(h.returnDate).toLocaleDateString() : '—'}</td>
                        <td>
                          <span className={`sa-badge ${h.status === 'Returned' ? 'success' : h.status === 'Overdue' ? 'danger' : 'neutral'}`}>{h.status}</span>
                        </td>
                        <td style={{ fontSize: 11 }}>{h.fineAmount > 0 ? `KES ${h.fineAmount}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   BORROWINGS
   ========================================================= */
function Borrowings({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('Borrowed');
  const [q, setQ] = useState('');
  const [actionBusy, setActionBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (q) params.set('q', q);
      const res = await secureFetch(`/api/librarian/borrowings?${params.toString()}`);
      if (res.ok) setRows(await res.json());
    } finally { setLoading(false); }
  }, [statusFilter, q]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const returnBook = async (id) => {
    if (!window.confirm('Mark this borrowing as returned?')) return;
    setActionBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/return/${id}`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Return failed.');
      if (data.fineAmount > 0) alert(`Book returned. Fine assessed: KES ${data.fineAmount}`);
      await load(); onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setActionBusy(null); }
  };

  const extend = async (id) => {
    const daysStr = window.prompt('Extend due date by how many days? (1–60)', '7');
    if (!daysStr) return;
    const days = Number(daysStr);
    if (!days || days < 1 || days > 60) return alert('Enter a number between 1 and 60.');
    setActionBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/borrowings/${id}/extend`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Extend failed.');
      await load();
    } catch (e) { alert(e.message); }
    finally { setActionBusy(null); }
  };

  const statusBadge = (s) => {
    const map = { Borrowed: 'neutral', Overdue: 'danger', Returned: 'success', Lost: 'danger' };
    return <span className={`sa-badge ${map[s] || 'neutral'}`}>{s}</span>;
  };

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <h3 className="sa-card-title">Borrowings</h3>
        <button className="sa-btn secondary" onClick={load} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </div>

      <div className="sa-filters" style={{ marginBottom: 14 }}>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="Borrowed">Borrowed</option>
          <option value="Overdue">Overdue</option>
          <option value="Returned">Returned</option>
          <option value="Lost">Lost</option>
        </select>
        <div className="sa-search-box">
          <Search size={14} />
          <input placeholder="Search member or book…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead>
            <tr><th>Member</th><th>Book</th><th>Borrowed</th><th>Due</th><th>Status</th><th>Fine</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan="7" className="sa-empty">Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan="7" className="sa-empty">No borrowings found.</td></tr>}
            {rows.map(b => {
              const overdue = b.status === 'Borrowed' && new Date(b.dueDate) < new Date();
              return (
                <tr key={b._id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{b.userId?.name || '—'}</div>
                    <div style={{ fontSize: 10, color: 'var(--sa-muted)' }}>{b.userId?.studentId || b.userId?.email || ''}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.bookId?.title || '—'}</div>
                    <div style={{ fontSize: 10, color: 'var(--sa-muted)' }}>{b.bookId?.author || ''}</div>
                  </td>
                  <td style={{ fontSize: 11 }}>{new Date(b.borrowDate).toLocaleDateString()}</td>
                  <td style={{ fontSize: 11, color: overdue ? '#ef4444' : 'inherit' }}>
                    {new Date(b.dueDate).toLocaleDateString()}
                  </td>
                  <td>{statusBadge(b.status)}</td>
                  <td style={{ fontSize: 11 }}>
                    {b.fineAmount > 0 ? (
                      <span style={{ color: b.fineWaived ? '#10b981' : b.chargedToFees ? '#2563eb' : '#ef4444', fontWeight: 700 }}>
                        KES {b.fineAmount}
                        {b.fineWaived && ' (waived)'}
                        {b.chargedToFees && ' (charged)'}
                      </span>
                    ) : '—'}
                  </td>
                  <td>
                    <div className="sa-actions">
                      {b.status !== 'Returned' && (
                        <>
                          <button
                            className="sa-icon-btn"
                            title="Return book"
                            onClick={() => returnBook(b._id)}
                            disabled={actionBusy === b._id}
                          >
                            <CheckCircle2 size={14} color="#10b981" />
                          </button>
                          <button
                            className="sa-icon-btn"
                            title="Extend due date"
                            onClick={() => extend(b._id)}
                            disabled={actionBusy === b._id}
                          >
                            <Clock size={14} color="#4f46e5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================
   RESERVATIONS
   ========================================================= */
function Reservations({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('Pending');
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await secureFetch(`/api/librarian/reservations/all?status=${status}`);
      if (res.ok) setRows(await res.json());
    } finally { setLoading(false); }
  }, [status]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const fulfil = async (id) => {
    if (!window.confirm('Fulfil this reservation? (will create a borrowing)')) return;
    setBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/reservations/${id}/fulfil`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Fulfil failed.');
      await load(); onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setBusy(null); }
  };

  const cancel = async (id) => {
    const reason = window.prompt('Cancel reason (optional):', '');
    if (reason === null) return;
    setBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/reservations/${id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Cancel failed.');
      await load(); onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setBusy(null); }
  };

  const decline = async (id) => {
    const reason = window.prompt('Reason for declining this request (optional):', '');
    if (reason === null) return;
    setBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/reservations/${id}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Decline failed.');
      await load();
      onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setBusy(null); }
  };

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <h3 className="sa-card-title">Reservations</h3>
        <div className="sa-filters" style={{ marginBottom: 0 }}>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="Pending">Pending</option>
            <option value="Fulfilled">Fulfilled</option>
            <option value="Declined">Declined</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          <button className="sa-btn secondary" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead><tr><th>Book</th><th>Member</th><th>Reserved</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan="5" className="sa-empty">Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan="5" className="sa-empty">No reservations.</td></tr>}
            {rows.map(r => (
              <tr key={r._id}>
                <td><b>{r.bookId?.title || '—'}</b></td>
                <td>{r.userId?.name || '—'}</td>
                <td style={{ fontSize: 11 }}>{new Date(r.reservedAt).toLocaleString()}</td>
                <td>
                  <span className={`sa-badge ${r.status === 'Pending' ? 'neutral' : r.status === 'Fulfilled' ? 'success' : 'danger'}`}>
                    {r.status}
                  </span>
                </td>
                <td>
                  {r.status === 'Pending' && (
                    <div className="sa-actions">
                      <button className="sa-icon-btn" title="Approve and issue book" onClick={() => fulfil(r._id)} disabled={busy === r._id}>
                        <CheckCircle2 size={14} color="#10b981" />
                      </button>
                      <button className="sa-icon-btn" title="Decline request" onClick={() => decline(r._id)} disabled={busy === r._id}>
                        <XCircle size={14} color="#ef4444" />
                      </button>
                      <button className="sa-icon-btn" title="Cancel reservation" onClick={() => cancel(r._id)} disabled={busy === r._id}>
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================
   MEMBERS
   ========================================================= */
function Members() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('search', q);
      const res = await secureFetch(`/api/librarian/members/status?${params.toString()}`);
      if (res.ok) setRows(await res.json());
    } finally { setLoading(false); }
  }, [q]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <h3 className="sa-card-title">Library Members</h3>
        <button className="sa-btn secondary" onClick={load} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </div>

      <div className="sa-filters" style={{ marginBottom: 14 }}>
        <div className="sa-search-box">
          <Search size={14} />
          <input placeholder="Search by name, email, admission…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead><tr><th>Member</th><th>Role</th><th>Active</th><th>Overdue</th><th>Fines</th><th>Actions</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan="6" className="sa-empty">Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan="6" className="sa-empty">No members found.</td></tr>}
            {rows.map(m => (
              <tr key={m._id}>
                <td>
                  <div style={{ fontWeight: 700 }}>{m.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--sa-muted)' }}>{m.admissionNumber || m.email}</div>
                </td>
                <td>{m.role}</td>
                <td>{m.activeBorrows}</td>
                <td>
                  <span className={`sa-badge ${m.overdueBorrows > 0 ? 'danger' : 'success'}`}>
                    {m.overdueBorrows}
                  </span>
                </td>
                <td>{m.outstandingFines > 0 ? <b style={{ color: '#ef4444' }}>KES {m.outstandingFines}</b> : '—'}</td>
                <td>
                  <button className="sa-icon-btn" title="View history" onClick={() => setViewing(m)}>
                    <ChevronRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewing && <MemberHistoryModal userId={viewing._id} name={viewing.name} onClose={() => setViewing(null)} />}
    </div>
  );
}

function MemberHistoryModal({ userId, name, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    (async () => {
      const res = await secureFetch(`/api/librarian/members/${userId}/history`);
      if (res.ok) setData(await res.json());
    })();
  }, [userId]);

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
        <div className="sa-modal-header">
          <h2>{name} — Library History</h2>
          <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        {!data ? <div className="sa-empty">Loading…</div> : (
          <div className="sa-table-wrapper">
            <table className="sa-table">
              <thead><tr><th>Book</th><th>Borrowed</th><th>Due</th><th>Returned</th><th>Status</th><th>Fine</th></tr></thead>
              <tbody>
                {(data.borrowings || []).length === 0 && <tr><td colSpan="6" className="sa-empty">No borrowings yet.</td></tr>}
                {(data.borrowings || []).map(b => (
                  <tr key={b._id}>
                    <td>{b.bookId?.title}</td>
                    <td style={{ fontSize: 11 }}>{new Date(b.borrowDate).toLocaleDateString()}</td>
                    <td style={{ fontSize: 11 }}>{new Date(b.dueDate).toLocaleDateString()}</td>
                    <td style={{ fontSize: 11 }}>{b.returnDate ? new Date(b.returnDate).toLocaleDateString() : '—'}</td>
                    <td>
                      <span className={`sa-badge ${b.status === 'Returned' ? 'success' : b.status === 'Overdue' ? 'danger' : 'neutral'}`}>{b.status}</span>
                    </td>
                    <td style={{ fontSize: 11 }}>{b.fineAmount > 0 ? `KES ${b.fineAmount}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   FINES
   ========================================================= */
function Fines({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('outstanding');
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await secureFetch(`/api/librarian/fines?filter=${filter}`);
      if (res.ok) {
        const data = await res.json();
        setRows(data.fines || []);
        setTotal(data.total || 0);
      }
    } finally { setLoading(false); }
  }, [filter]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const waive = async (id) => {
    const reason = window.prompt('Reason for waiving this fine:');
    if (!reason || !reason.trim()) return;
    setBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/borrowings/${id}/waive-fine`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Waive failed.');
      await load(); onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setBusy(null); }
  };

  const charge = async (id) => {
    if (!window.confirm('Charge this fine to the student\'s fee statement?')) return;
    setBusy(id);
    try {
      const res = await secureFetch(`/api/librarian/borrowings/${id}/charge-to-fees`, { method: 'POST' });
      if (!res.ok) throw new Error((await res.json()).message || 'Charge failed.');
      await load(); onChanged?.();
    } catch (e) { alert(e.message); }
    finally { setBusy(null); }
  };

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <div>
          <h3 className="sa-card-title">Fines</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--sa-muted)' }}>
            Total in view: <b>KES {Number(total).toLocaleString()}</b> across {rows.length} fine{rows.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="sa-filters" style={{ marginBottom: 0 }}>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="outstanding">Outstanding</option>
            <option value="charged">Charged to fees</option>
            <option value="waived">Waived</option>
            <option value="all">All</option>
          </select>
          <button className="sa-btn secondary" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead><tr><th>Member</th><th>Book</th><th>Fine</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan="5" className="sa-empty">Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan="5" className="sa-empty">No fines.</td></tr>}
            {rows.map(f => (
              <tr key={f._id}>
                <td>
                  <div style={{ fontWeight: 700 }}>{f.userId?.name || '—'}</div>
                  <div style={{ fontSize: 10, color: 'var(--sa-muted)' }}>{f.userId?.admissionNumber || f.userId?.email}</div>
                </td>
                <td>{f.bookId?.title}</td>
                <td><b>KES {f.fineAmount}</b></td>
                <td>
                  {f.fineWaived ? <span className="sa-badge success">Waived</span>
                    : f.chargedToFees ? <span className="sa-badge neutral">Charged to fees</span>
                    : <span className="sa-badge danger">Outstanding</span>}
                </td>
                <td>
                  {!f.fineWaived && !f.chargedToFees && (
                    <div className="sa-actions">
                      <button className="sa-icon-btn" title="Waive fine" onClick={() => waive(f._id)} disabled={busy === f._id}>
                        <XCircle size={14} color="#ef4444" />
                      </button>
                      <button className="sa-icon-btn" title="Charge to fees" onClick={() => charge(f._id)} disabled={busy === f._id}>
                        <DollarSign size={14} color="#2563eb" />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================
   DIGITAL BOOKS
   ========================================================= */
function DigitalBooks() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ digital: 'true' });
      if (q) params.set('q', q);
      const res = await secureFetch(`/api/librarian/books?${params.toString()}`);
      if (res.ok) setRows(await res.json());
    } finally { setLoading(false); }
  }, [q]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  return (
    <div className="sa-card">
      <div className="sa-table-header">
        <div>
          <h3 className="sa-card-title">Digital Library</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--sa-muted)' }}>
            {rows.length} digital resource{rows.length === 1 ? '' : 's'}
          </p>
        </div>
        <button className="sa-btn secondary" onClick={load} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </div>

      <div className="sa-filters" style={{ marginBottom: 14 }}>
        <div className="sa-search-box">
          <Search size={14} />
          <input placeholder="Search digital resources…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {loading ? <div className="sa-empty">Loading…</div>
        : rows.length === 0 ? (
          <div className="sa-empty">
            <Library size={32} style={{ opacity: 0.5 }} />
            <p>No digital resources yet. Add a book and mark it as "Digital resource".</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
            {rows.map(b => (
              <div key={b._id} style={{ background: 'var(--sa-bg)', border: '1px solid var(--sa-border)', borderRadius: 12, padding: 12 }}>
                <div style={{ height: 100, background: 'var(--sa-surface)', borderRadius: 8, overflow: 'hidden', marginBottom: 10, display: 'grid', placeItems: 'center' }}>
                  {b.coverUrl ? <img src={b.coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <FileText size={26} color="var(--sa-muted)" />}
                </div>
                <b style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>{b.title}</b>
                <span style={{ fontSize: 11, color: 'var(--sa-muted)' }}>{b.author}</span>
                {b.digitalFileUrl && (
                  <a
                    href={b.digitalFileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sa-btn secondary"
                    style={{ marginTop: 10, width: '100%', fontSize: 11, justifyContent: 'center', padding: '6px 10px' }}
                  >
                    <Download size={11} /> Open
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

/* =========================================================
   REPORTS
   ========================================================= */
function Reports() {
  const [inventory, setInventory] = useState(null);
  const [overdue, setOverdue] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [inv, ov] = await Promise.all([
        secureFetch('/api/librarian/reports/inventory').then(r => r.ok ? r.json() : null),
        secureFetch('/api/librarian/reports/overdue').then(r => r.ok ? r.json() : null),
      ]);
      setInventory(inv);
      setOverdue(ov);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const exportCSV = () => {
    if (!inventory?.byCategory) return;
    const header = 'Category,Titles,Total Copies,Available\n';
    const body = inventory.byCategory.map(c => `${c._id},${c.titles},${c.totalCopies},${c.available}`).join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `library-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="sa-card">
        <div className="sa-table-header">
          <h3 className="sa-card-title">Inventory by category</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="sa-btn secondary" onClick={load} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
            <button className="sa-btn primary" onClick={exportCSV} disabled={!inventory}>
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>
        {!inventory ? <div className="sa-empty">Loading…</div>
          : (inventory.byCategory || []).length === 0 ? <div className="sa-empty">No data.</div>
          : (
            <table className="sa-table">
              <thead><tr><th>Category</th><th>Titles</th><th>Total copies</th><th>Available</th></tr></thead>
              <tbody>
                {inventory.byCategory.map(c => (
                  <tr key={c._id}>
                    <td><b>{c._id}</b></td>
                    <td>{c.titles}</td>
                    <td>{c.totalCopies}</td>
                    <td><span className="sa-badge success">{c.available}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      <div className="sa-card">
        <h3 className="sa-card-title">Overdue report</h3>
        {!overdue ? <div className="sa-empty">Loading…</div>
          : (overdue.overdue || []).length === 0 ? (
            <div className="sa-empty" style={{ padding: 30 }}>
              <CheckCircle2 size={32} color="#10b981" />
              <p>No overdue items. Library is up to date.</p>
            </div>
          ) : (
            <table className="sa-table">
              <thead><tr><th>Member</th><th>Book</th><th>Due</th><th>Days overdue</th><th>Contact</th></tr></thead>
              <tbody>
                {overdue.overdue.map(o => (
                  <tr key={o._id}>
                    <td>{o.userId?.name}</td>
                    <td>{o.bookId?.title}</td>
                    <td style={{ fontSize: 11 }}>{new Date(o.dueDate).toLocaleDateString()}</td>
                    <td><span className="sa-badge danger">{o.daysOverdue}</span></td>
                    <td style={{ fontSize: 11, color: 'var(--sa-muted)' }}>{o.userId?.guardianPhone || o.userId?.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </div>
  );
}