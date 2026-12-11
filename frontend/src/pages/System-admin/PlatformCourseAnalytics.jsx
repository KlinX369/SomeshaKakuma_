import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3, Search, X } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function initialRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { from: dateKey(start), to: dateKey(end) };
}

function displayDate(value) {
  if (!value) return '—';
  const dateValue = String(value);
  const date = new Date(`${dateValue.length === 7 ? `${dateValue}-01` : dateValue.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, dateValue.length === 7
    ? { month: 'short', year: 'numeric' }
    : { month: 'short', day: 'numeric' });
}

function displayDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function formatDuration(seconds = 0) {
  const totalMinutes = Math.max(0, Math.round(Number(seconds || 0) / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function percent(value) {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${Math.round(numeric)}%` : '—';
}

function queryString(values) {
  return new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined && value !== '')).toString();
}

export default function PlatformCourseAnalytics({ courses = [] }) {
  const [range, setRange] = useState(initialRange);
  const [period, setPeriod] = useState('all');
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [courseAnalytics, setCourseAnalytics] = useState(null);
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseError, setCourseError] = useState('');
  const [learners, setLearners] = useState([]);
  const [learnerPage, setLearnerPage] = useState(1);
  const [learnerPagination, setLearnerPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [learnerSearch, setLearnerSearch] = useState('');
  const [learnerStatus, setLearnerStatus] = useState('all');
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directoryLearners, setDirectoryLearners] = useState([]);
  const [directoryPagination, setDirectoryPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState('');
  const [selectedLearnerId, setSelectedLearnerId] = useState('');
  const [learnerScope, setLearnerScope] = useState('course');
  const [returnToGlobalProfile, setReturnToGlobalProfile] = useState(false);
  const [globalTrendCourseId, setGlobalTrendCourseId] = useState('all');
  const [learnerAnalytics, setLearnerAnalytics] = useState(null);
  const [learnerLoading, setLearnerLoading] = useState(false);
  const [learnerError, setLearnerError] = useState('');
  const drawerRef = useRef(null);
  const drawerCloseRef = useRef(null);

  const validRange = period === 'all' || (range.from && range.to && range.from <= range.to);
  const rangeQuery = useMemo(() => (
    period === 'all' ? { period: 'all' } : { from: range.from, to: range.to }
  ), [period, range.from, range.to]);
  const analyticsCourses = overview?.courses || courses;
  const filteredCourses = useMemo(() => analyticsCourses.filter((course) => (
    (categoryFilter === 'all' || course.category === categoryFilter) &&
    (levelFilter === 'all' || course.level === levelFilter)
  )), [analyticsCourses, categoryFilter, levelFilter]);
  const selectedCourse = analyticsCourses.find((course) => String(course.id || course._id) === selectedCourseId);
  const categories = useMemo(() => [...new Set(analyticsCourses.map((course) => course.category).filter(Boolean))].sort(), [analyticsCourses]);
  const levels = useMemo(() => [...new Set(analyticsCourses.map((course) => course.level).filter(Boolean))].sort(), [analyticsCourses]);
  const cohortDaily = courseAnalytics?.daily || [];
  const learnerTotalPages = learnerPagination.totalPages || 0;
  const directoryTotalPages = directoryPagination.totalPages || 0;

  useEffect(() => {
    let active = true;
    requestJson('/api/system-admin/courses/management/overview')
      .then((data) => {
        if (!Array.isArray(data.courses) || !data.overview) {
          throw new Error('The course analytics service returned an invalid overview.');
        }
        if (active) setOverview(data);
      })
      .catch((error) => {
        if (active) setOverviewError(error.message);
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (selectedCourseId === 'all' || !validRange) return undefined;
    let active = true;
    const courseId = encodeURIComponent(selectedCourseId);
    const analyticsQuery = queryString(rangeQuery);
    const learnerQuery = queryString({
      page: learnerPage,
      limit: 25,
      search: learnerSearch.trim(),
      status: learnerStatus,
    });
    Promise.resolve()
      .then(() => {
        if (active) {
          setCourseLoading(true);
          setCourseError('');
        }
        return Promise.all([
          requestJson(`/api/system-admin/courses/${courseId}/analytics?${analyticsQuery}`),
          requestJson(`/api/system-admin/courses/${courseId}/learners?${learnerQuery}`),
        ]);
      })
      .then(([analytics, learnerData]) => {
        if (!Array.isArray(analytics.daily) || !Array.isArray(learnerData.learners)) {
          throw new Error('The course analytics service returned an invalid response.');
        }
        if (!active) return;
        setCourseAnalytics(analytics);
        setLearners(learnerData.learners);
        setLearnerPagination(learnerData.pagination || { page: 1, total: 0, totalPages: 0 });
      })
      .catch((error) => {
        if (active) setCourseError(error.message);
      })
      .finally(() => {
        if (active) setCourseLoading(false);
      });
    return () => { active = false; };
  }, [learnerPage, learnerSearch, learnerStatus, rangeQuery, selectedCourseId, validRange]);

  useEffect(() => {
    if (selectedCourseId !== 'all') return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      const query = queryString({ page: directoryPage, limit: 25, search: directorySearch.trim() });
      setDirectoryLoading(true);
      setDirectoryError('');
      requestJson(`/api/system-admin/courses/learners?${query}`)
        .then((data) => {
          if (!Array.isArray(data.learners)) throw new Error('The learner directory returned an invalid response.');
          if (!active) return;
          setDirectoryLearners(data.learners);
          setDirectoryPagination(data.pagination || { page: 1, total: 0, totalPages: 0 });
        })
        .catch((error) => {
          if (active) setDirectoryError(error.message);
        })
        .finally(() => {
          if (active) setDirectoryLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [directoryPage, directorySearch, selectedCourseId]);

  useEffect(() => {
    if (!selectedLearnerId || !validRange) return undefined;
    let active = true;
    const query = queryString(rangeQuery);
    Promise.resolve()
      .then(() => {
        if (active) {
          setLearnerLoading(true);
          setLearnerError('');
          setLearnerAnalytics(null);
        }
        const path = learnerScope === 'global'
          ? `/api/system-admin/learners/${encodeURIComponent(selectedLearnerId)}/analytics?${query}`
          : `/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/learners/${encodeURIComponent(selectedLearnerId)}/analytics?${query}`;
        return requestJson(path);
      })
      .then((data) => {
        if (active) setLearnerAnalytics(data);
      })
      .catch((error) => {
        if (active) setLearnerError(error.message);
      })
      .finally(() => {
        if (active) setLearnerLoading(false);
      });
    return () => { active = false; };
  }, [learnerScope, rangeQuery, selectedCourseId, selectedLearnerId, validRange]);

  useEffect(() => {
    if (!selectedLearnerId) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscapeAndTrapFocus = (event) => {
      if (event.key === 'Escape') {
        setSelectedLearnerId('');
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...(drawerRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
      ) || [])];
      if (!focusable.length) return;
      if (event.shiftKey && document.activeElement === focusable[0]) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) {
        event.preventDefault();
        focusable[0].focus();
      }
    };
    drawerCloseRef.current?.focus();
    window.addEventListener('keydown', closeOnEscapeAndTrapFocus);
    return () => {
      window.removeEventListener('keydown', closeOnEscapeAndTrapFocus);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [selectedLearnerId]);

  const selectCourse = (courseId) => {
    setSelectedCourseId(courseId);
    setCourseAnalytics(null);
    setLearners([]);
    setCourseLoading(false);
    setCourseError('');
    setLearnerPage(1);
    setLearnerSearch('');
    setLearnerStatus('all');
    setSelectedLearnerId('');
  };

  const openLearner = (learnerId) => {
    setLearnerAnalytics(null);
    setLearnerError('');
    setLearnerScope('course');
    setReturnToGlobalProfile(false);
    setSelectedLearnerId(learnerId);
  };

  const openGlobalLearner = (learnerId) => {
    setLearnerAnalytics(null);
    setLearnerError('');
    setLearnerScope('global');
    setReturnToGlobalProfile(false);
    setSelectedLearnerId(learnerId);
  };

  const openLearnerCourse = (courseId) => {
    setSelectedCourseId(courseId);
    setCourseAnalytics(null);
    setLearners([]);
    setCourseError('');
    setLearnerScope('course');
    setReturnToGlobalProfile(true);
    setLearnerAnalytics(null);
    setLearnerError('');
  };

  const updateDate = (key, value) => {
    setPeriod('custom');
    setRange((current) => ({ ...current, [key]: value }));
  };

  const selectPeriod = (value) => {
    setPeriod(value);
    if (value === 'all' || value === 'custom') return;
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - Number(value) + 1);
    setRange({ from: dateKey(start), to: dateKey(end) });
  };

  const globalTrend = useMemo(() => {
    if (learnerScope !== 'global' || !learnerAnalytics?.timeline) return [];
    const rows = new Map();
    learnerAnalytics.timeline
      .filter((item) => globalTrendCourseId === 'all' || item.courseId === globalTrendCourseId)
      .forEach((item) => {
        const row = rows.get(item.date) || {
          date: item.date,
          activeSeconds: 0,
          lessonsCompleted: 0,
          scorePercentTotal: 0,
          assignmentsGraded: 0,
        };
        row.activeSeconds += Number(item.activeSeconds || 0);
        row.lessonsCompleted += Number(item.lessonsCompleted || 0);
        row.scorePercentTotal += Number(item.averageScorePercent || 0) * Number(item.assignmentsGraded || 0);
        row.assignmentsGraded += Number(item.assignmentsGraded || 0);
        rows.set(item.date, row);
      });
    return [...rows.values()]
      .map((row) => ({
        ...row,
        averageScorePercent: row.assignmentsGraded
          ? row.scorePercentTotal / row.assignmentsGraded
          : null,
      }))
      .sort((left, right) => left.date.localeCompare(right.date));
  }, [globalTrendCourseId, learnerAnalytics, learnerScope]);

  if (overviewLoading) return <div className="pc-analytics-loading" role="status">Loading course analytics…</div>;
  if (overviewError) return <div className="pc-alert error" role="alert">{overviewError}</div>;

  const overall = overview.overview;
  const courseDistribution = filteredCourses.map((course) => ({
    ...course,
    label: course.title.length > 22 ? `${course.title.slice(0, 20)}…` : course.title,
  }));
  const selectedLearner = learners.find((learner) => learner.id === selectedLearnerId);
  const student = learnerAnalytics?.learner;
  const enrollment = learnerAnalytics?.enrollment || {};
  const learnerSummary = learnerAnalytics?.summary || {};
  const learnerPerformanceTrend = learnerAnalytics?.performanceTrend || learnerAnalytics?.performance || [];

  return (
    <section className="pc-analytics" aria-labelledby="pc-analytics-title">
      <style>{styles}{supplementaryStyles}</style>
      <header className="pc-analytics-header">
        <div>
          <h3 id="pc-analytics-title">Online course analytics</h3>
          <p>{period === 'all' ? 'All available history, grouped by month.' : 'Activity trends for the selected dates.'} Active-time tracking starts at rollout.</p>
        </div>
        <div className="pc-analytics-filters">
          <label>Reporting period
            <select value={period} onChange={(event) => selectPeriod(event.target.value)}>
              <option value="all">All available history</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="365">Last 12 months</option>
              <option value="custom">Custom dates</option>
            </select>
          </label>
          {period === 'custom' && (
            <>
              <label>From<input type="date" value={range.from} max={range.to} onChange={(event) => updateDate('from', event.target.value)} /></label>
              <label>To<input type="date" value={range.to} min={range.from} max={dateKey(new Date())} onChange={(event) => updateDate('to', event.target.value)} /></label>
            </>
          )}
        </div>
      </header>
      {!validRange && <p className="pc-analytics-error" role="alert">Choose a valid date range.</p>}

      <div className="pc-analytics-kpis" aria-label="All-course overview">
        <div><span>Courses</span><strong>{overall.totalCourses}</strong></div>
        <div><span>Published</span><strong>{overall.publishedCourses}</strong></div>
        <div><span>Individual learners</span><strong>{overall.totalLearners}</strong></div>
        <div><span>Enrollments</span><strong>{overall.totalEnrollments}</strong></div>
        <div><span>Completed</span><strong>{overall.completedEnrollments}</strong></div>
        <div><span>Completion rate</span><strong>{percent(overall.completionRate)}</strong></div>
      </div>

      <div className="pc-analytics-course-controls">
        <label>Course
          <select value={selectedCourseId} onChange={(event) => selectCourse(event.target.value)}>
            <option value="all">All courses</option>
            {analyticsCourses.map((course) => <option key={course.id || course._id} value={course.id || course._id}>{course.title}</option>)}
          </select>
        </label>
        <label>Category
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
        <label>Level
          <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
            <option value="all">All levels</option>
            {levels.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
      </div>

      {selectedCourseId === 'all' ? (
        <>
        <div className="pc-analytics-overview">
          <section className="pc-analytics-chart">
            <div className="pc-analytics-section-heading"><div><h4>Course distribution</h4><p>Enrollments and completions across the platform.</p></div></div>
            {courseDistribution.length ? (
              <div className="pc-chart-frame pc-chart-tall">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={courseDistribution} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke="#e9efea" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#617067', fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={55} />
                    <YAxis allowDecimals={false} tick={{ fill: '#617067', fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="enrollmentCount" name="Enrollments" fill="#28794b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="completedCount" name="Completed" fill="#d2a44c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="pc-analytics-empty">No courses match these filters.</p>}
          </section>
          <section className="pc-analytics-course-table">
            <div className="pc-analytics-section-heading"><div><h4>Courses</h4><p>Select a course to inspect its learners and trends.</p></div></div>
            {filteredCourses.length ? (
              <div className="pc-analytics-table-wrap">
                <table>
                  <thead><tr><th>Course</th><th>Level</th><th>Learners</th><th>Completion</th><th /></tr></thead>
                  <tbody>{filteredCourses.map((course) => (
                    <tr key={course.id || course._id}>
                      <td><b>{course.title}</b><small>{course.category || 'Uncategorized'}</small></td>
                      <td>{course.level || '—'}</td>
                      <td>{course.enrollmentCount || 0}</td>
                      <td>{percent(course.completionRate)}</td>
                      <td><button type="button" className="pc-analytics-link" onClick={() => selectCourse(String(course.id || course._id))}>View course</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="pc-analytics-empty">No courses match these filters.</p>}
          </section>
        </div>
        <section className="pc-analytics-learners pc-global-directory">
          <div className="pc-analytics-section-heading">
            <div><h4>Learners across courses</h4><p>Search once to compare an individual learner’s progress and study time across enrolled courses.</p></div>
            <span>{directoryPagination.total || 0} learners</span>
          </div>
          <label className="pc-learner-search"><Search size={15} /><input value={directorySearch} onChange={(event) => {
            setDirectorySearch(event.target.value);
            setDirectoryPage(1);
          }} placeholder="Search learner name or email" aria-label="Search learners across all courses" /></label>
          {directoryError && <p className="pc-analytics-error" role="alert">{directoryError}</p>}
          {directoryLoading && !directoryLearners.length ? <p className="pc-analytics-empty" role="status">Loading learners…</p> : directoryLearners.length ? (
            <div className="pc-analytics-table-wrap">
              <table>
                <thead><tr><th>Learner</th><th>Courses</th><th>Completed</th><th>Enrollments</th><th /></tr></thead>
                <tbody>{directoryLearners.map((learner) => (
                  <tr key={learner.id}>
                    <td><b>{learner.name || 'Unnamed learner'}</b><small>{learner.email}</small></td>
                    <td>{learner.courseCount}</td>
                    <td>{learner.completedCourses}</td>
                    <td>{learner.enrollments}</td>
                    <td><button type="button" className="pc-analytics-link" onClick={() => openGlobalLearner(learner.id)}>View all courses</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="pc-analytics-empty">{directorySearch ? 'No learners match this search.' : 'No individual learners are enrolled yet.'}</p>}
          {directoryTotalPages > 1 && <div className="pc-pagination">
            <button type="button" onClick={() => setDirectoryPage((page) => Math.max(1, page - 1))} disabled={directoryPage <= 1}><ChevronLeft size={15} /> Previous</button>
            <span>Page {directoryPage} of {directoryTotalPages}</span>
            <button type="button" onClick={() => setDirectoryPage((page) => Math.min(directoryTotalPages, page + 1))} disabled={directoryPage >= directoryTotalPages}>Next <ChevronRight size={15} /></button>
          </div>}
        </section>
        </>
      ) : (
        <>
          <div className="pc-analytics-course-title">
            <div><button type="button" className="pc-analytics-back" onClick={() => selectCourse('all')}><ArrowLeft size={15} /> All courses</button><h4>{selectedCourse?.title || courseAnalytics?.course?.title || 'Course analytics'}</h4></div>
            {courseLoading && <span role="status">Updating…</span>}
          </div>
          {courseError && <p className="pc-analytics-error" role="alert">{courseError}</p>}
          {courseAnalytics && validRange && !courseError && (
            <>
              <div className="pc-analytics-kpis pc-analytics-course-kpis">
                <div><span>Enrolled learners</span><strong>{courseAnalytics.summary?.enrolled ?? selectedCourse?.enrollmentCount ?? 0}</strong></div>
                <div><span>Completed</span><strong>{courseAnalytics.summary?.completed ?? selectedCourse?.completedCount ?? 0}</strong></div>
                <div><span>Completion rate</span><strong>{percent(courseAnalytics.summary?.completionRate ?? selectedCourse?.completionRate)}</strong></div>
                <div><span>Active learners</span><strong>{courseAnalytics.summary?.activeLearners ?? 0}</strong></div>
                <div><span>Active study time</span><strong>{formatDuration(courseAnalytics.summary?.totalActiveSeconds)}</strong></div>
                <div><span>Average score</span><strong>{percent(courseAnalytics.summary?.averageScorePercent)}</strong></div>
              </div>
              <div className="pc-analytics-chart-grid">
                <section className="pc-analytics-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Learning activity</h4><p>Active learners and completed lessons, by {courseAnalytics.bucket === 'month' ? 'month' : 'day'}.</p></div></div>
                  {cohortDaily.length ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={cohortDaily} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis allowDecimals={false} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} />
                        <Area type="monotone" dataKey="activeLearners" name="Active learners" stroke="#28794b" fill="#dcefe1" strokeWidth={2} />
                        <Area type="monotone" dataKey="lessonsCompleted" name="Lessons completed" stroke="#d2a44c" fill="#f8efd9" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No activity recorded in this period.</p>}
                  {(learnerAnalytics.activity || []).length > 0 && <div className="pc-learner-day-list">
                    {learnerAnalytics.activity.map((day) => (
                      <div key={day.date}><b>{displayDate(day.date)}</b><span>{day.visits || 0} visits · {day.lessonsCompleted || 0} lessons · {day.assignmentsGraded || 0} graded</span></div>
                    ))}
                  </div>}
                </section>
                <section className="pc-analytics-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Assessment performance</h4><p>Average normalized assignment score, by {courseAnalytics.bucket === 'month' ? 'month' : 'day'} graded.</p></div></div>
                  {cohortDaily.some((item) => item.averageScorePercent !== null && item.averageScorePercent !== undefined) ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={cohortDaily} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} formatter={(value) => [`${Math.round(Number(value))}%`, 'Average score']} />
                        <Line type="monotone" dataKey="averageScorePercent" name="Average score" stroke="#28794b" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No graded assignments recorded in this period.</p>}
                </section>
                <section className="pc-analytics-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Active study time</h4><p>Verified active seconds, by {courseAnalytics.bucket === 'month' ? 'month' : 'day'}.</p></div></div>
                  {cohortDaily.some((item) => item.activeSeconds > 0) ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={cohortDaily} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis tickFormatter={(value) => formatDuration(value)} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} formatter={(value) => [formatDuration(value), 'Active time']} />
                        <Bar dataKey="activeSeconds" name="Active time" fill="#28794b" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">Active-time reporting begins when learners study after tracking is enabled.</p>}
                </section>
                <section className="pc-analytics-learners">
                  <div className="pc-analytics-section-heading"><div><h4>Learners</h4><p>{learnerPagination.total || 0} enrolled in this course. Select a learner to view their timeline.</p></div></div>
                  <div className="pc-learner-filters">
                    <label className="pc-learner-search"><Search size={15} /><input value={learnerSearch} onChange={(event) => { setLearnerSearch(event.target.value); setLearnerPage(1); }} placeholder="Search learner name or email" aria-label="Search learners" /></label>
                    <label className="pc-learner-status">Status<select value={learnerStatus} onChange={(event) => { setLearnerStatus(event.target.value); setLearnerPage(1); }}><option value="all">All learners</option><option value="enrolled">In progress</option><option value="completed">Completed</option></select></label>
                  </div>
                  {courseLoading && !learners.length ? <p className="pc-analytics-empty" role="status">Loading learners…</p> : learners.length ? (
                    <div className="pc-analytics-table-wrap">
                      <table>
                        <thead><tr><th>Learner</th><th>Status</th><th>Enrolled</th><th>Completed</th><th /></tr></thead>
                        <tbody>{learners.map((learner) => (
                          <tr key={learner.id}>
                            <td><b>{learner.name}</b><small>{learner.email}</small></td>
                            <td><span className={`pc-learner-status-pill ${learner.status}`}>{learner.status === 'completed' ? 'Completed' : 'In progress'}</span></td>
                            <td>{displayDate(learner.enrolledAt)}</td>
                            <td>{displayDate(learner.completedAt)}</td>
                            <td><button type="button" className="pc-analytics-link" onClick={() => openLearner(learner.id)}>View details</button></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  ) : <p className="pc-analytics-empty">No learners match this filter.</p>}
                  {learnerTotalPages > 1 && <div className="pc-pagination"><button type="button" onClick={() => setLearnerPage((page) => Math.max(1, page - 1))} disabled={learnerPage <= 1}><ChevronLeft size={15} /> Previous</button><span>Page {learnerPage} of {learnerTotalPages}</span><button type="button" onClick={() => setLearnerPage((page) => Math.min(learnerTotalPages, page + 1))} disabled={learnerPage >= learnerTotalPages}>Next <ChevronRight size={15} /></button></div>}
                </section>
              </div>
            </>
          )}
        </>
      )}

      {selectedLearnerId && (
        <div className="pc-learner-drawer-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedLearnerId('');
        }}>
          <aside className="pc-learner-drawer" role="dialog" aria-modal="true" aria-labelledby="pc-learner-drawer-title" ref={drawerRef}>
            <header>
              <div>
                {returnToGlobalProfile && <button type="button" className="pc-analytics-back" onClick={() => {
                  setSelectedCourseId('all');
                  setLearnerScope('global');
                  setReturnToGlobalProfile(false);
                  setLearnerAnalytics(null);
                  setLearnerError('');
                }}><ArrowLeft size={14} /> All-course profile</button>}
                <h3 id="pc-learner-drawer-title">{student?.name || selectedLearner?.name || 'Learner details'}</h3>
                <p>{student?.email || selectedLearner?.email}</p>
              </div>
              <button type="button" className="pc-icon-button" aria-label="Close learner details" ref={drawerCloseRef} onClick={() => setSelectedLearnerId('')}><X size={18} /></button>
            </header>
            {learnerError && <p className="pc-analytics-error" role="alert">{learnerError}</p>}
            {learnerLoading && <p className="pc-analytics-empty" role="status">Loading learner timeline…</p>}
            {learnerAnalytics && learnerScope === 'global' ? (
              <>
                <div className="pc-learner-summary">
                  <div><span>Enrolled courses</span><strong>{learnerAnalytics.summary.courseCount}</strong></div>
                  <div><span>Completed</span><strong>{learnerAnalytics.summary.completedCourses}</strong></div>
                  <div><span>Active time</span><strong>{formatDuration(learnerAnalytics.summary.totalActiveSeconds)}</strong></div>
                  <div><span>Current streak</span><strong>{learnerAnalytics.summary.streakDays} days</strong></div>
                  <div><span>Average score</span><strong>{percent(learnerAnalytics.summary.averageScorePercent)}</strong></div>
                </div>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Study time by course</h4><p>All measured active lesson time across this learner’s courses.</p></div></div>
                  {learnerAnalytics.courses.length ? <div className="pc-chart-frame pc-chart-tall">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={learnerAnalytics.courses} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 8 }}>
                        <CartesianGrid stroke="#e9efea" horizontal={false} />
                        <XAxis type="number" tickFormatter={formatDuration} tick={{ fill: '#617067', fontSize: 10 }} />
                        <YAxis type="category" dataKey="title" width={120} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip formatter={(value) => [formatDuration(value), 'Active time']} />
                        <Bar dataKey="totalActiveSeconds" name="Active time" fill="#28794b" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No course enrollments are available.</p>}
                </section>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading">
                    <div><h4>Performance over time</h4><p>{period === 'all' ? 'Monthly averages across available history.' : 'Average graded assignment score for the selected period.'}</p></div>
                    <label className="pc-learner-status">Course trend
                      <select value={globalTrendCourseId} onChange={(event) => setGlobalTrendCourseId(event.target.value)}>
                        <option value="all">All courses</option>
                        {learnerAnalytics.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                      </select>
                    </label>
                  </div>
                  {globalTrend.length ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={globalTrend} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} formatter={(value) => [`${Math.round(Number(value))}%`, 'Average score']} />
                        <Line type="monotone" dataKey="averageScorePercent" name="Average score" stroke="#28794b" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No graded assignments recorded in this period.</p>}
                </section>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Study activity over time</h4><p>Choose one course or compare total active time across all courses.</p></div></div>
                  {globalTrend.length ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={globalTrend} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis tickFormatter={formatDuration} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} formatter={(value) => [formatDuration(value), 'Active time']} />
                        <Area type="monotone" dataKey="activeSeconds" name="Active time" stroke="#28794b" fill="#dcefe1" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No activity recorded in this period.</p>}
                </section>
                <section className="pc-analytics-learners">
                  <div className="pc-analytics-section-heading"><div><h4>Course progress</h4><p>Compare completion, study time, streaks and assessment averages.</p></div></div>
                  <div className="pc-analytics-table-wrap">
                    <table>
                      <thead><tr><th>Course</th><th>Category / level</th><th>Progress</th><th>Active time</th><th>Streak</th><th>Average score</th><th /></tr></thead>
                      <tbody>{learnerAnalytics.courses.map((course) => (
                        <tr key={course.id}>
                          <td><b>{course.title}</b><small>{course.status === 'completed' ? 'Completed' : 'In progress'} · enrolled {displayDate(course.enrolledAt)}</small></td>
                          <td>{[course.category, course.level].filter(Boolean).join(' · ') || '—'}</td>
                          <td>{percent(course.progressPercent)}</td>
                          <td>{formatDuration(course.totalActiveSeconds)}</td>
                          <td>{course.streakDays} days / {course.longestStreak} best</td>
                          <td>{percent(course.averageScorePercent)}</td>
                          <td><button type="button" className="pc-analytics-link" onClick={() => openLearnerCourse(course.id)}>Open course</button></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </section>
                <p className="pc-analytics-disclaimer"><Clock3 size={14} /> Active time is measured only while a lesson is visible and the learner is active. Reporting begins when tracking was enabled.</p>
              </>
            ) : learnerAnalytics ? (
              <>
                <div className="pc-learner-summary">
                  <div><span>Course progress</span><strong>{percent(enrollment.progressPercent)}</strong></div>
                  <div><span>Active time</span><strong>{formatDuration(learnerSummary.totalActiveSeconds)}</strong></div>
                  <div><span>Current streak</span><strong>{learnerSummary.streakDays || 0} days</strong></div>
                  <div><span>Longest streak</span><strong>{learnerSummary.longestStreak || 0} days</strong></div>
                  <div><span>Average score</span><strong>{percent(learnerSummary.averageScorePercent)}</strong></div>
                </div>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Study activity</h4><p>Active study time, by {learnerAnalytics.bucket === 'month' ? 'month' : 'day'}.</p></div></div>
                  {(learnerAnalytics.activity || []).length ? <div className="pc-chart-frame">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={learnerAnalytics.activity} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#e9efea" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                        <YAxis tickFormatter={(value) => formatDuration(value)} tick={{ fill: '#617067', fontSize: 10 }} />
                        <Tooltip labelFormatter={displayDate} formatter={(value, name) => [name === 'Active time' ? formatDuration(value) : value, name]} />
                        <Area type="monotone" dataKey="activeSeconds" name="Active time" stroke="#28794b" fill="#dcefe1" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div> : <p className="pc-analytics-empty">No activity recorded in this period.</p>}
                </section>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Assessment history</h4><p>{learnerAnalytics.bucket === 'month' ? 'Average normalized score, by month.' : 'Normalized score for each graded assignment.'}</p></div></div>
                  {learnerPerformanceTrend.length ? (
                    <>
                      <div className="pc-chart-frame">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={learnerPerformanceTrend} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                            <CartesianGrid stroke="#e9efea" vertical={false} />
                            <XAxis dataKey="date" tickFormatter={displayDate} tick={{ fill: '#617067', fontSize: 10 }} minTickGap={24} />
                            <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: '#617067', fontSize: 10 }} />
                            <Tooltip labelFormatter={displayDate} formatter={(value) => [`${Math.round(Number(value))}%`, 'Score']} />
                            <Line type="monotone" dataKey="scorePercent" name="Score" stroke="#28794b" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                      <ul className="pc-learner-grade-list">{learnerAnalytics.performance.map((grade, index) => (
                        <li key={grade.id || `${grade.assignmentId}-${grade.gradedAt || grade.date}-${index}`}><span><b>{grade.assignmentTitle}</b><small>Graded {displayDateTime(grade.gradedAt)}</small></span><strong>{grade.score} / {grade.maxScore} <small>{percent(grade.scorePercent)}</small></strong></li>
                      ))}</ul>
                    </>
                  ) : <p className="pc-analytics-empty">No graded assignments recorded in this period.</p>}
                </section>
                <section className="pc-learner-chart">
                  <div className="pc-analytics-section-heading"><div><h4>Lesson completions</h4><p>{enrollment.completedLessons || 0} of {enrollment.totalLessons || 0} lessons completed.</p></div></div>
                  {(learnerAnalytics.lessonCompletions || []).length ? <ul className="pc-learner-grade-list">{learnerAnalytics.lessonCompletions.map((lesson) => (
                    <li key={lesson.lessonId}><span><b>{lesson.title}</b><small>Completed {displayDate(lesson.date)}</small></span><span className="pc-learner-complete">Complete</span></li>
                  ))}</ul> : <p className="pc-analytics-empty">No lesson completions recorded in this period.</p>}
                </section>
                <p className="pc-analytics-disclaimer"><Clock3 size={14} /> Active time is measured only while the lesson is visible and the learner is active. Time reporting starts when tracking is enabled.</p>
              </>
            ) : null}
          </aside>
        </div>
      )}
    </section>
  );
}

const styles = `
.pc-analytics{display:grid;gap:16px;color:#24342a}.pc-analytics-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px}.pc-analytics-header h3{margin:0 0 5px;font-size:17px}.pc-analytics-header p,.pc-analytics-section-heading p{margin:0;color:#627167;font-size:11px;line-height:1.5}.pc-analytics-filters{display:flex;gap:8px}.pc-analytics-filters label,.pc-analytics-course-controls label,.pc-learner-status{display:grid;gap:5px;color:#506054;font-size:10px;font-weight:700}.pc-analytics-filters input,.pc-analytics-course-controls select,.pc-learner-status select{min-width:120px;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:8px;color:#27372c;font:inherit;font-size:11px}.pc-analytics-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border-top:1px solid #e4eae5;border-bottom:1px solid #e4eae5}.pc-analytics-kpis>div{display:grid;gap:6px;padding:13px 15px;border-right:1px solid #e4eae5}.pc-analytics-kpis>div:first-child{padding-left:0}.pc-analytics-kpis>div:last-child{border-right:0}.pc-analytics-kpis span,.pc-learner-summary span{color:#627167;font-size:10px}.pc-analytics-kpis strong{font-size:21px;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.pc-analytics-course-controls{display:flex;align-items:end;gap:10px;padding:12px;border:1px solid #e2e9e3;border-radius:10px;background:#f8fbf8}.pc-analytics-course-controls label:first-child{flex:1}.pc-analytics-course-controls select{width:100%}.pc-analytics-overview{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}.pc-analytics-chart,.pc-analytics-course-table,.pc-analytics-learners,.pc-learner-chart{min-width:0;border:1px solid #e2e9e3;border-radius:10px;padding:14px;background:#fff}.pc-analytics-section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:10px}.pc-analytics-section-heading h4{margin:0 0 4px;font-size:13px}.pc-chart-frame{height:245px;min-width:0}.pc-chart-tall{height:310px}.pc-analytics-table-wrap{width:100%;overflow:auto}.pc-analytics-table-wrap table{width:100%;border-collapse:collapse;font-size:11px;text-align:left}.pc-analytics-table-wrap th{padding:9px 8px;color:#627167;font-size:9px;white-space:nowrap}.pc-analytics-table-wrap td{padding:10px 8px;border-top:1px solid #edf1ed;white-space:nowrap}.pc-analytics-table-wrap td:first-child{white-space:normal;min-width:140px}.pc-analytics-table-wrap td b,.pc-analytics-table-wrap td small{display:block}.pc-analytics-table-wrap td small{margin-top:3px;color:#627167;font-size:9px;overflow-wrap:anywhere}.pc-analytics-link{border:0;background:transparent;color:#24683b;padding:5px 0;cursor:pointer;font:inherit;font-size:10px;font-weight:750;text-decoration:underline;text-underline-offset:3px}.pc-analytics-link:hover{color:#174d37}.pc-analytics-empty,.pc-analytics-loading{padding:18px 10px;color:#627167;text-align:center;font-size:11px}.pc-analytics-course-title{display:flex;align-items:flex-end;justify-content:space-between;gap:10px}.pc-analytics-course-title h4{margin:5px 0 0;font-size:17px}.pc-analytics-course-title>span{color:#627167;font-size:10px}.pc-analytics-back{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:#24683b;padding:0;cursor:pointer;font:inherit;font-size:10px;font-weight:700}.pc-analytics-course-kpis{grid-template-columns:repeat(6,minmax(0,1fr))}.pc-analytics-chart-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}.pc-analytics-learners{grid-column:1/-1}.pc-learner-filters{display:flex;align-items:end;gap:10px;margin-bottom:10px}.pc-learner-search{display:flex;align-items:center;gap:7px;flex:1;min-width:0;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:0 9px;color:#627167}.pc-learner-search input{width:100%;min-width:0;border:0;outline:0;padding:9px 0;color:#27372c;font:inherit;font-size:11px}.pc-learner-status select{min-width:135px}.pc-learner-status-pill{display:inline-flex;padding:4px 7px;border-radius:20px;background:#fff4df;color:#8c6312;font-size:9px;font-weight:750}.pc-learner-status-pill.completed{background:#e6f4ea;color:#237342}.pc-pagination{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-top:12px;color:#627167;font-size:10px}.pc-pagination button{display:inline-flex;align-items:center;gap:4px;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:7px 9px;color:#315d3d;cursor:pointer;font:inherit}.pc-pagination button:disabled{opacity:.5;cursor:not-allowed}.pc-analytics-error{color:#a23a2b;font-size:12px}.pc-learner-drawer-backdrop{position:fixed;inset:0;z-index:1100;display:flex;justify-content:flex-end;background:rgba(12,28,18,.48)}.pc-learner-drawer{width:min(100%,620px);height:100%;overflow-y:auto;border-left:1px solid #dce5dd;background:#fff;padding:22px;color:#24342a;box-shadow:-14px 0 45px rgba(13,33,20,.18)}.pc-learner-drawer>header{display:flex;justify-content:space-between;align-items:flex-start;gap:15px;padding-bottom:16px;border-bottom:1px solid #e5ebe6}.pc-learner-drawer>header span{color:#627167;font-size:9px;font-weight:750;letter-spacing:.08em}.pc-learner-drawer>header h3{margin:5px 0;font-size:20px}.pc-learner-drawer>header p{margin:0;color:#627167;font-size:11px}.pc-learner-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:15px 0;border-bottom:1px solid #e5ebe6}.pc-learner-summary>div{display:grid;gap:6px;padding:10px;border-right:1px solid #e5ebe6}.pc-learner-summary>div:first-child{padding-left:0}.pc-learner-summary>div:last-child{border-right:0}.pc-learner-summary strong{font-size:17px;font-variant-numeric:tabular-nums}.pc-learner-chart{margin:13px 0;padding:13px}.pc-learner-day-list{display:grid;gap:0;margin-top:6px}.pc-learner-day-list>div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #edf1ed;color:#627167;font-size:10px}.pc-learner-day-list b{color:#34483a}.pc-learner-grade-list{display:grid;gap:0;list-style:none;padding:0;margin:6px 0 0}.pc-learner-grade-list li{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:10px 0;border-top:1px solid #edf1ed;font-size:10px}.pc-learner-grade-list li span{display:grid;gap:3px}.pc-learner-grade-list li b{font-size:11px}.pc-learner-grade-list li small{color:#627167;font-size:9px}.pc-learner-grade-list li strong{white-space:nowrap}.pc-learner-complete{color:#237342;font-size:9px;font-weight:750}.pc-analytics-disclaimer{display:flex;align-items:flex-start;gap:7px;color:#627167;font-size:10px;line-height:1.5}.pc-analytics-disclaimer svg{flex:none}.pc-learner-drawer :focus-visible{outline:3px solid #8fc39b;outline-offset:2px}
@media(max-width:980px){.pc-analytics-kpis,.pc-analytics-course-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.pc-analytics-kpis>div:nth-child(3){border-right:0}.pc-analytics-kpis>div:nth-child(n+4){border-top:1px solid #e4eae5}.pc-analytics-overview{grid-template-columns:1fr}}
@media(max-width:680px){.pc-analytics-header{display:grid}.pc-analytics-filters{width:100%}.pc-analytics-filters label{flex:1}.pc-analytics-filters input{min-width:0;width:100%;box-sizing:border-box}.pc-analytics-course-controls{display:grid;grid-template-columns:1fr 1fr}.pc-analytics-course-controls label:first-child{grid-column:1/-1}.pc-analytics-chart-grid{grid-template-columns:1fr}.pc-analytics-learners{grid-column:auto}.pc-learner-filters{align-items:stretch;flex-direction:column}.pc-learner-status select{width:100%}.pc-learner-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.pc-learner-summary>div:nth-child(2){border-right:0}.pc-learner-summary>div:nth-child(n+3){border-top:1px solid #e5ebe6}.pc-learner-drawer{padding:16px}.pc-analytics-kpis>div{padding:10px}.pc-analytics-kpis strong{font-size:18px}.pc-chart-frame{height:220px}}
@media(max-width:420px){.pc-analytics-course-controls{grid-template-columns:1fr}.pc-analytics-course-controls label:first-child{grid-column:auto}.pc-analytics-kpis,.pc-analytics-course-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.pc-analytics-kpis>div:nth-child(3){border-right:1px solid #e4eae5}.pc-analytics-kpis>div:nth-child(even){border-right:0}.pc-analytics-kpis>div:nth-child(n+3){border-top:1px solid #e4eae5}.pc-learner-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.pc-learner-summary>div:nth-child(even){border-right:0}.pc-learner-summary>div:nth-child(n+3){border-top:1px solid #e5ebe6}.pc-learner-grade-list li{align-items:flex-start;flex-direction:column}}
`;

const supplementaryStyles = `
.pc-analytics-filters select{min-width:170px;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:8px;color:#27372c;font:inherit;font-size:11px}
.pc-global-directory>.pc-learner-search{margin-bottom:10px}
.pc-learner-drawer .pc-analytics-section-heading select{min-width:150px;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:8px;color:#27372c;font:inherit;font-size:11px}
.pc-analytics-filters :focus-visible,.pc-global-directory :focus-visible{outline:3px solid #8fc39b;outline-offset:2px}
@media(max-width:680px){.pc-analytics-filters{display:grid;grid-template-columns:1fr 1fr}.pc-analytics-filters label:first-child{grid-column:1/-1}.pc-analytics-filters input,.pc-analytics-filters select{box-sizing:border-box;width:100%;min-width:0}.pc-learner-drawer .pc-analytics-section-heading{flex-direction:column}.pc-learner-drawer .pc-analytics-section-heading select{width:100%}}
`;
