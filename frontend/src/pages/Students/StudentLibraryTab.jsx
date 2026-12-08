import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, BookOpen, BookOpenCheck, Bookmark, Clock3, Download,
  Library, RefreshCw, Search, X,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const readJson = async (response) => response.json().catch(() => ({}));
const dateText = (value) => value ? new Date(value).toLocaleDateString() : '—';

export default function StudentLibraryTab() {
  const [books, setBooks] = useState([]);
  const [loans, setLoans] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('catalog');
  const [digitalLinks, setDigitalLinks] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (nextPage = 1, nextQuery = '') => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: '24' });
      if (nextQuery) params.set('q', nextQuery);
      const [booksResponse, loansResponse, reservationsResponse] = await Promise.all([
        secureFetch(`/api/student/library/books?${params}`),
        secureFetch('/api/student/library/loans'),
        secureFetch('/api/student/library/reservations'),
      ]);
      const [booksData, loansData, reservationsData] = await Promise.all([
        readJson(booksResponse),
        readJson(loansResponse),
        readJson(reservationsResponse),
      ]);
      if (!booksResponse.ok) throw new Error(booksData.message || 'Unable to load the library catalog.');
      if (!loansResponse.ok) throw new Error(loansData.message || 'Unable to load your loans.');
      if (!reservationsResponse.ok) throw new Error(reservationsData.message || 'Unable to load your requests.');
      setBooks(Array.isArray(booksData.books) ? booksData.books : []);
      setPage(booksData.page || nextPage);
      setPages(booksData.pages || 1);
      setLoans(Array.isArray(loansData.loans) ? loansData.loans : []);
      setReservations(Array.isArray(reservationsData.reservations) ? reservationsData.reservations : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load library data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(1, ''); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const submitSearch = (event) => {
    event.preventDefault();
    const nextQuery = search.trim();
    setQuery(nextQuery);
    void load(1, nextQuery);
  };

  const requestBook = async (book) => {
    setBusy(book._id);
    setError('');
    try {
      const response = await secureFetch('/api/student/library/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: book._id }),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to request this book.');
      await load(page, query);
    } catch (requestError) {
      setError(requestError.message || 'Unable to request this book.');
    } finally {
      setBusy('');
    }
  };

  const cancelRequest = async (reservationId) => {
    setBusy(reservationId);
    setError('');
    try {
      const response = await secureFetch(`/api/student/library/reservations/${reservationId}`, {
        method: 'DELETE',
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to cancel this request.');
      await load(page, query);
    } catch (cancelError) {
      setError(cancelError.message || 'Unable to cancel this request.');
    } finally {
      setBusy('');
    }
  };

  const getDigitalAccess = async (book) => {
    setBusy(book._id);
    setError('');
    try {
      const response = await secureFetch(`/api/student/library/books/${book._id}/digital`);
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to access this digital book.');
      setDigitalLinks((current) => ({ ...current, [book._id]: data.url }));
    } catch (accessError) {
      setError(accessError.message || 'Unable to access this digital book.');
    } finally {
      setBusy('');
    }
  };

  const activeLoanBookIds = new Set(
    loans.filter((loan) => ['Borrowed', 'Overdue'].includes(loan.status))
      .map((loan) => String(loan.bookId?._id || loan.bookId))
  );
  const pendingBookIds = new Set(
    reservations.filter((reservation) => reservation.status === 'Pending')
      .map((reservation) => String(reservation.bookId?._id || reservation.bookId))
  );

  return (
    <section className="student-library">
      <style>{styles}</style>
      <div className="student-library-head">
        <div>
          <span className="student-library-kicker"><Library size={14} /> SCHOOL LIBRARY</span>
          <h2>Find your next read</h2>
          <p>Browse school books, request a physical copy, or open a digital resource.</p>
        </div>
        <button className="student-library-refresh" onClick={() => void load(page, query)} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'student-library-spin' : ''} />
          Refresh
        </button>
      </div>

      <form className="student-library-search" onSubmit={submitSearch}>
        <Search size={17} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search title, author, category, or ISBN"
          aria-label="Search library catalog"
        />
        <button type="submit">Search</button>
      </form>

      <div className="student-library-tabs" role="tablist" aria-label="Library views">
        {[
          ['catalog', 'Catalog', <BookOpen size={15} />],
          ['loans', `My loans (${loans.length})`, <BookOpenCheck size={15} />],
          ['requests', `Requests (${reservations.length})`, <Bookmark size={15} />],
        ].map(([value, label, icon]) => (
          <button
            type="button"
            role="tab"
            aria-selected={view === value}
            className={view === value ? 'active' : ''}
            key={value}
            onClick={() => setView(value)}
          >
            {icon}{label}
          </button>
        ))}
      </div>

      {error && <div className="student-library-error" role="alert"><AlertCircle size={16} />{error}</div>}

      {loading ? (
        <div className="student-library-empty"><RefreshCw size={20} className="student-library-spin" />Loading library…</div>
      ) : view === 'catalog' ? (
        <>
          {books.length ? (
            <div className="student-library-grid">
              {books.map((book) => {
                const hasLoan = activeLoanBookIds.has(String(book._id));
                const hasRequest = pendingBookIds.has(String(book._id));
                return (
                  <article className="student-book-card" key={book._id}>
                    <div className="student-book-cover">
                      {book.coverUrl
                        ? <img src={book.coverUrl} alt="" loading="lazy" />
                        : <BookOpen size={28} />}
                      {book.isDigital && <span>Digital</span>}
                    </div>
                    <div className="student-book-copy">
                      <h3>{book.title}</h3>
                      <p className="student-book-author">{book.author || 'Author not listed'}</p>
                      <p className="student-book-description">{book.description || book.category || 'School library resource'}</p>
                      <div className="student-book-meta">
                        <span>{book.category || 'General'}</span>
                        {!book.isDigital && <span>{book.availableCopies} available</span>}
                      </div>
                    </div>
                    <div className="student-book-actions">
                      {book.isDigital ? (
                        digitalLinks[book._id] ? (
                          <a href={digitalLinks[book._id]} target="_blank" rel="noopener noreferrer">
                            <Download size={15} /> Open digital copy
                          </a>
                        ) : (
                          <button type="button" onClick={() => void getDigitalAccess(book)} disabled={busy === book._id}>
                            <Download size={15} />{busy === book._id ? 'Checking access…' : 'Access digital copy'}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => void requestBook(book)}
                          disabled={busy === book._id || hasLoan || hasRequest}
                        >
                          <Bookmark size={15} />
                          {hasLoan ? 'Already borrowed' : hasRequest ? 'Request pending' : busy === book._id ? 'Sending request…' : 'Request to borrow'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="student-library-empty"><BookOpen size={22} />No books match your search.</div>
          )}
          {pages > 1 && (
            <div className="student-library-pagination">
              <button type="button" onClick={() => void load(page - 1, query)} disabled={page <= 1 || loading}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" onClick={() => void load(page + 1, query)} disabled={page >= pages || loading}>Next</button>
            </div>
          )}
        </>
      ) : view === 'loans' ? (
        <div className="student-library-list">
          {loans.length ? loans.map((loan) => (
            <article key={loan._id} className="student-library-row">
              <BookOpenCheck size={19} />
              <div><b>{loan.bookId?.title || 'Book'}</b><span>{loan.bookId?.author || 'Author not listed'}</span></div>
              <span className={`student-library-status ${loan.status.toLowerCase()}`}>{loan.status}</span>
              <span className="student-library-due"><Clock3 size={14} />Due {dateText(loan.dueDate)}</span>
            </article>
          )) : <div className="student-library-empty">You do not have any library loans yet.</div>}
        </div>
      ) : (
        <div className="student-library-list">
          {reservations.length ? reservations.map((reservation) => (
            <article key={reservation._id} className="student-library-row">
              <Bookmark size={19} />
              <div><b>{reservation.bookId?.title || 'Book'}</b><span>{reservation.bookId?.author || 'Author not listed'}</span></div>
              <span className={`student-library-status ${reservation.status.toLowerCase()}`}>{reservation.status}</span>
              <span className="student-library-due">Requested {dateText(reservation.reservedAt)}</span>
              {reservation.decisionNote && <span className="student-library-decision">{reservation.decisionNote}</span>}
              {reservation.status === 'Pending' && (
                <button
                  type="button"
                  className="student-library-cancel"
                  onClick={() => void cancelRequest(reservation._id)}
                  disabled={busy === reservation._id}
                  aria-label={`Cancel request for ${reservation.bookId?.title || 'book'}`}
                >
                  <X size={15} /> Cancel
                </button>
              )}
            </article>
          )) : <div className="student-library-empty">You have no book requests.</div>}
        </div>
      )}
    </section>
  );
}

const styles = `
.student-library{color:var(--text,#17231e)}
.student-library-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin:2px 0 18px}
.student-library-head h2{margin:8px 0 4px;font-size:22px;letter-spacing:-.03em}
.student-library-head p{margin:0;color:#64736c;font-size:13px}
.student-library-kicker{display:flex;align-items:center;gap:6px;color:#17815b;font-size:10px;font-weight:800;letter-spacing:.1em}
.student-library-refresh,.student-library-search button,.student-book-actions button,.student-book-actions a,.student-library-pagination button,.student-library-cancel{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid #d5e0da;border-radius:9px;background:#fff;color:#24513d;font-size:12px;font-weight:700;cursor:pointer;text-decoration:none}
.student-library-refresh{padding:9px 12px}.student-library-refresh:disabled,.student-book-actions button:disabled,.student-library-pagination button:disabled{opacity:.55;cursor:not-allowed}
.student-library-search{display:flex;align-items:center;gap:10px;border:1px solid #dce5df;border-radius:12px;background:#f8fbf9;padding:5px 6px 5px 13px;color:#64736c}
.student-library-search input{flex:1;min-width:0;height:38px;border:0;outline:0;background:transparent;color:inherit;font-size:13px}
.student-library-search button{padding:9px 16px;background:#145b43;color:white;border-color:#145b43}
.student-library-tabs{display:flex;gap:6px;overflow-x:auto;border-bottom:1px solid #e3ebe6;margin:16px 0;padding-bottom:8px}
.student-library-tabs button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;padding:9px 11px;border:0;border-radius:8px;background:transparent;color:#64736c;font-size:12px;font-weight:700;cursor:pointer}
.student-library-tabs button.active{background:#e8f4ed;color:#145b43}
.student-library-error{display:flex;align-items:center;gap:8px;background:#fff1f0;color:#a4342e;padding:10px 12px;border-radius:9px;margin:10px 0;font-size:12px}
.student-library-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:13px}
.student-book-card{display:flex;min-width:0;flex-direction:column;border:1px solid #e0e9e3;border-radius:13px;background:#fff;overflow:hidden;box-shadow:0 6px 18px #183e2b0a}
.student-book-cover{height:112px;position:relative;display:grid;place-items:center;background:linear-gradient(135deg,#eaf5ee,#dcece3);color:#4b8065;overflow:hidden}
.student-book-cover img{width:100%;height:100%;object-fit:cover}
.student-book-cover span{position:absolute;top:8px;right:8px;padding:4px 7px;border-radius:20px;background:#145b43;color:#fff;font-size:10px;font-weight:700}
.student-book-copy{padding:12px 12px 5px;flex:1}
.student-book-copy h3{margin:0;font-size:14px;line-height:1.35;color:#1b3025}
.student-book-author{margin:4px 0;color:#607368;font-size:11px}
.student-book-description{display:-webkit-box;min-height:31px;margin:8px 0;color:#718078;font-size:11px;line-height:1.45;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.student-book-meta{display:flex;justify-content:space-between;gap:6px;color:#708077;font-size:10px}
.student-book-actions{padding:10px 12px 12px}
.student-book-actions button,.student-book-actions a{width:100%;min-height:36px;padding:8px 10px;background:#f4faf6}
.student-library-list{display:grid;gap:8px}
.student-library-row{display:flex;align-items:center;gap:12px;padding:12px;border:1px solid #e1e9e4;border-radius:10px;background:#fff;color:#4c715e}
.student-library-row>div{flex:1;min-width:0;color:#1b3025}
.student-library-row b,.student-library-row span{display:block}
.student-library-row>div span{margin-top:3px;color:#718078;font-size:11px}
.student-library-status{padding:5px 8px;border-radius:20px;background:#edf3ef;color:#53645a;font-size:10px;font-weight:700}
.student-library-status.pending{background:#fff5df;color:#8b621c}.student-library-status.fulfilled,.student-library-status.borrowed{background:#e4f5ea;color:#216541}.student-library-status.cancelled,.student-library-status.overdue{background:#fff0ee;color:#a33b32}
.student-library-status.declined{background:#fff0ee;color:#a33b32}.student-library-decision{grid-column:2 / -1;color:#6b756f;font-size:12px}
.student-library-due{display:flex!important;align-items:center;gap:5px;color:#66756c;font-size:11px}
.student-library-cancel{padding:7px 9px;color:#9e3b35}
.student-library-empty{display:flex;min-height:130px;align-items:center;justify-content:center;gap:9px;color:#708077;font-size:13px}
.student-library-pagination{display:flex;align-items:center;justify-content:center;gap:14px;padding-top:16px;color:#66756c;font-size:12px}
.student-library-pagination button{padding:8px 11px}
.student-library-spin{animation:student-library-spin .9s linear infinite}@keyframes student-library-spin{to{transform:rotate(360deg)}}
html.dark-theme .student-library{color:#edf5f0}html.dark-theme .student-library-head p,html.dark-theme .student-library-author,html.dark-theme .student-book-description,html.dark-theme .student-book-meta,html.dark-theme .student-library-due{color:#a4b4aa}
html.dark-theme .student-library-search,html.dark-theme .student-book-card,html.dark-theme .student-library-row{background:#13211a;border-color:#2b4436;color:#c5d8cb}
html.dark-theme .student-library-search input,html.dark-theme .student-book-copy h3,html.dark-theme .student-library-row>div{color:#edf5f0}
html.dark-theme .student-library-tabs{border-bottom-color:#2b4436}html.dark-theme .student-library-tabs button{color:#a4b4aa}html.dark-theme .student-library-tabs button.active{background:#1b3c2a;color:#aee0bd}
html.dark-theme .student-library-refresh,html.dark-theme .student-book-actions button,html.dark-theme .student-book-actions a,html.dark-theme .student-library-pagination button,html.dark-theme .student-library-cancel{background:#1b2b21;border-color:#35523f;color:#c3e3cb}
html.dark-theme .student-book-cover{background:#1b3325;color:#aee0bd}
@media(max-width:600px){.student-library-head{align-items:flex-start}.student-library-head h2{font-size:19px}.student-library-head p{max-width:250px;font-size:12px}.student-library-refresh{padding:8px}.student-library-row{align-items:flex-start;flex-wrap:wrap}.student-library-row>div{min-width:calc(100% - 44px)}.student-library-status,.student-library-due{margin-left:31px}.student-library-cancel{margin-left:auto}}
`;
