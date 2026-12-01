import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Download, Mail,
  Printer, Search, TrendingUp, Users,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer,
  Tooltip as ChartTooltip, XAxis, YAxis,
} from 'recharts';
import { secureFetch } from '../../auth/authApi';
import QRCode from 'qrcode';
import ReportCardDocument from './ReportCardDocument';
import { createDefaultReportTemplate } from './reportTemplateDefaults';
import './ReportsTab.css';
import './reportDesigner.css';

const loadJson = async (url) => {
  const response = await secureFetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
};

const average = (value) => `${Number(value || 0).toFixed(1)}%`;
const EMPTY_REPORTS = [];

export default function ReportsTab() {
  const [options, setOptions] = useState({ school: null, classes: [], streams: [], exams: [] });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [template, setTemplate] = useState(createDefaultReportTemplate);
  const [templateLoading, setTemplateLoading] = useState(true);
  const [sendingStudentId, setSendingStudentId] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [verification, setVerification] = useState(null);
  const [verificationError, setVerificationError] = useState('');
  const [issuingStudentId, setIssuingStudentId] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [optionsData, templateResponse] = await Promise.all([
          loadJson('/api/sch-admin/reports/options'),
          secureFetch('/api/sch-admin/templates/report-card'),
        ]);
        const templateData = await templateResponse.json().catch(() => ({}));
        if (!templateResponse.ok) throw new Error(templateData.message || 'Failed to load the report template.');
        if (!active) return;
        setOptions({
          school: optionsData.school || null,
          classes: optionsData.classes || [],
          streams: optionsData.streams || [],
          exams: optionsData.exams || [],
        });
        setExamId(optionsData.exams?.[0]?._id || '');
        const activeTemplate = optionsData.reportTemplate ||
          templateData.reportCardTemplates?.find((item) => item.id === templateData.activeReportCardTemplateId) ||
          templateData.reportCardTemplates?.[0];
        if (activeTemplate) setTemplate(activeTemplate);
        else {
          const legacyTemplate = createDefaultReportTemplate();
          legacyTemplate.config.logoUrl = templateData.branding?.logoUrl || '';
          legacyTemplate.config.primaryColor = templateData.branding?.bandColour || legacyTemplate.config.primaryColor;
          legacyTemplate.config.accentColor = templateData.branding?.accentColour || legacyTemplate.config.accentColor;
          legacyTemplate.config.showStudentPhoto = templateData.branding?.showStudentPhoto !== false;
          legacyTemplate.config.reportTitle = templateData.header?.documentTitle || legacyTemplate.config.reportTitle;
          legacyTemplate.config.address = templateData.header?.addressLine || '';
          legacyTemplate.config.phone = templateData.header?.phone || '';
          legacyTemplate.config.email = templateData.header?.email || '';
          legacyTemplate.config.motto = templateData.header?.motto || '';
          legacyTemplate.config.classTeacherName = templateData.remarks?.classTeacherName || '';
          legacyTemplate.config.principalName = templateData.remarks?.principalName || '';
          legacyTemplate.config.classTeacherRemark = templateData.remarks?.classTeacherRemark || '';
          legacyTemplate.config.principalRemark = templateData.remarks?.principalRemark || '';
          setTemplate(legacyTemplate);
        }
      } catch (error) {
        if (active) setOptionsError(error.message || 'Could not load reports.');
      } finally {
        if (active) {
          setOptionsLoading(false);
          setTemplateLoading(false);
        }
      }
    };
    load();
    return () => { active = false; };
  }, []);

  const reportQuery = useQuery({
    queryKey: ['schoolAdminReports', examId, classId, streamId, page],
    queryFn: () => {
      const params = new URLSearchParams({ examId, page: String(page), pageSize: '50' });
      if (classId) params.set('classId', classId);
      if (streamId) params.set('streamId', streamId);
      return loadJson(`/api/sch-admin/reports/overview?${params.toString()}`);
    },
    enabled: Boolean(examId) && !optionsLoading,
    refetchInterval: examId ? 30000 : false,
    refetchIntervalInBackground: false,
  });

  const data = reportQuery.data;
  const reports = data?.students || EMPTY_REPORTS;
  const analytics = data?.analytics || {};
  const selectedReport = reports.find(
    (report) => String(report.student._id) === String(selectedStudentId)
  ) || reports[0];
  const reportExam = options.exams.find((exam) => String(exam._id) === String(examId)) || data?.exam;
  const availableStreams = options.streams.filter(
    (stream) => !classId || String(stream.classId?._id || stream.classId) === String(classId)
  );
  const visibleReports = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return reports;
    return reports.filter((report) => (
      `${report.student.name} ${report.student.studentId} ${report.student.className} ${report.student.streamName}`
        .toLowerCase()
        .includes(query)
    ));
  }, [reports, search]);

  const selectedStreamAverage = analytics.streamComparisons?.find(
    (item) => String(item.id) === String(selectedReport?.student.streamId)
  )?.average;
  const selectedClassAverage = analytics.classComparisons?.find(
    (item) => String(item.id) === String(selectedReport?.student.classId)
  )?.average;
  const studentVsGroup = selectedReport ? [
    { name: selectedReport.student.name.split(' ')[0], average: selectedReport.metrics.percentage, fill: '#2563eb' },
    { name: 'Stream average', average: selectedStreamAverage || 0, fill: '#14b8a6' },
    { name: 'Class average', average: selectedClassAverage || 0, fill: '#f59e0b' },
  ] : [];

  const handleEmailReport = async (studentId) => {
    setSendingStudentId(studentId);
    setEmailMessage('');
    setEmailError('');
    try {
      const response = await secureFetch(`/api/sch-admin/reports/students/${encodeURIComponent(studentId)}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not email the report.');
      setEmailMessage(
        result.verificationCode
          ? `${result.message || 'Report emailed to the parent or guardian.'} Code: ${result.verificationCode}`
          : result.message || 'Report emailed to the parent or guardian.'
      );
    } catch (error) {
      setEmailError(error.message || 'Could not email the report.');
    } finally {
      setSendingStudentId('');
    }
  };

  const selectReport = (studentId) => {
    setSelectedStudentId(studentId);
    setVerification(null);
    setVerificationError('');
  };

  const printStudentReport = async (studentId) => {
    setIssuingStudentId(studentId);
    setVerificationError('');
    try {
      const response = await secureFetch(`/api/sch-admin/reports/students/${encodeURIComponent(studentId)}/verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId, ...(classId ? { classId } : {}), ...(streamId ? { streamId } : {}) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not issue document verification.');
      const qrCode = await QRCode.toDataURL(result.verificationUrl, {
        width: 110,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      setSelectedStudentId(studentId);
      setVerification({ ...result, qrCode });
      window.setTimeout(() => window.print(), 180);
    } catch (error) {
      setVerificationError(error.message || 'Could not issue document verification.');
    } finally {
      setIssuingStudentId('');
    }
  };

  if (optionsLoading) return <div className="sa-card sa-empty">Loading school reports…</div>;

  return (
    <div className="sa-reports">
      <header className="sa-reports-head">
        <div>
          <h3>Reports &amp; performance</h3>
          <p>Review student report cards, compare results, rank classes, and email guardians. Analytics refresh every 30 seconds.</p>
        </div>
        {data?.updatedAt && <span className="sa-report-refresh">Last refreshed {new Date(data.updatedAt).toLocaleTimeString()}</span>}
      </header>

      {optionsError && <div className="sa-report-error"><AlertCircle size={15} />{optionsError}</div>}
      {reportQuery.isError && <div className="sa-report-error"><AlertCircle size={15} />{reportQuery.error.message}</div>}
      {emailMessage && <div className="sa-report-toast"><CheckCircle2 size={15} />{emailMessage}</div>}
      {emailError && <div className="sa-report-error"><AlertCircle size={15} />{emailError}</div>}
      {verificationError && <div className="sa-report-error"><AlertCircle size={15} />{verificationError}</div>}
      {verification && <div className="sa-report-toast"><CheckCircle2 size={15} />Verification code issued: {verification.verificationCode}</div>}

      <div className="sa-report-filters">
        <label>Exam
          <select value={examId} onChange={(event) => { setExamId(event.target.value); setPage(1); }}>
            {!options.exams.length && <option value="">No exams available</option>}
            {options.exams.map((exam) => <option key={exam._id} value={exam._id}>{exam.title} · {exam.academicYear} {exam.term}</option>)}
          </select>
        </label>
        <label>Class
          <select value={classId} onChange={(event) => { setClassId(event.target.value); setStreamId(''); setPage(1); }}>
            <option value="">All classes</option>
            {options.classes.map((classItem) => <option key={classItem._id} value={classItem._id}>{classItem.name}</option>)}
          </select>
        </label>
        <label>Stream
          <select value={streamId} onChange={(event) => { setStreamId(event.target.value); setPage(1); }}>
            <option value="">All streams</option>
            {availableStreams.map((stream) => <option key={stream._id} value={stream._id}>{stream.classId?.name ? `${stream.classId.name} · ` : ''}{stream.name}</option>)}
          </select>
        </label>
        <label>Refresh
          <button type="button" className="sa-report-page-btn" onClick={() => reportQuery.refetch()} disabled={!examId || reportQuery.isFetching}>
            <TrendingUp size={14} />{reportQuery.isFetching ? 'Updating…' : 'Refresh now'}
          </button>
        </label>
      </div>

      {!options.exams.length ? (
        <div className="sa-card sa-report-empty"><AlertCircle size={28} /><p>Create an exam and enter marks before generating student reports.</p></div>
      ) : reportQuery.isLoading ? (
        <div className="sa-card sa-report-empty">Loading exam results…</div>
      ) : data ? (
        <>
          <div className="sa-report-kpis">
            <div className="sa-report-kpi"><span>Students in selection</span><strong>{analytics.totalStudents || 0}</strong></div>
            <div className="sa-report-kpi"><span>Students with marks</span><strong>{analytics.scoredStudents || 0}</strong></div>
            <div className="sa-report-kpi"><span>Average performance</span><strong>{average(analytics.average)}</strong></div>
            <div className="sa-report-kpi"><span>Pass rate (50%+)</span><strong>{average(analytics.passRate)}</strong></div>
          </div>

          <div className="sa-report-charts">
            <article className="sa-report-chart">
              <h4>Class performance comparison &amp; ranking</h4>
              {analytics.classComparisons?.length ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={analytics.classComparisons} margin={{ top: 8, right: 12, left: -18, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
                    <XAxis dataKey="name" angle={-15} textAnchor="end" interval={0} height={48} />
                    <YAxis domain={[0, 100]} unit="%" />
                    <ChartTooltip formatter={(value) => [average(value), 'Average']} />
                    <Bar dataKey="average" name="Average" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="sa-report-empty">No class results to compare.</div>}
            </article>
            <article className="sa-report-chart">
              <h4>Stream performance comparison</h4>
              {analytics.streamComparisons?.length ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={analytics.streamComparisons} margin={{ top: 8, right: 12, left: -18, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
                    <XAxis dataKey="name" angle={-15} textAnchor="end" interval={0} height={48} />
                    <YAxis domain={[0, 100]} unit="%" />
                    <ChartTooltip formatter={(value) => [average(value), 'Average']} />
                    <Bar dataKey="average" name="Average" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="sa-report-empty">No stream results to compare.</div>}
            </article>
            <article className="sa-report-chart">
              <h4>Selected student vs class and stream</h4>
              {selectedReport ? (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={studentVsGroup} margin={{ top: 8, right: 12, left: -18, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
                    <XAxis dataKey="name" interval={0} />
                    <YAxis domain={[0, 100]} unit="%" />
                    <ChartTooltip formatter={(value) => [average(value), 'Average']} />
                    <Legend />
                    <Bar dataKey="average" name="Performance" radius={[4, 4, 0, 0]}>
                      {studentVsGroup.map((item) => <Cell key={item.name} fill={item.fill} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="sa-report-empty">Select a student to compare performance.</div>}
            </article>
            <article className="sa-report-chart sa-report-rankings">
              <h4>Top student rankings</h4>
              {analytics.topStudents?.length ? (
                <table>
                  <thead><tr><th>Rank</th><th>Student</th><th>Class / stream</th><th>Average</th><th>Grade</th></tr></thead>
                  <tbody>
                    {analytics.topStudents.map((student) => (
                      <tr key={student.studentId}>
                        <td>#{student.rank}</td>
                        <td>{student.name}</td>
                        <td>{student.className} · {student.streamName}</td>
                        <td>{average(student.average)}</td>
                        <td>{student.grade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <div className="sa-report-empty">No ranked results yet.</div>}
            </article>
          </div>

          <section className="sa-card sa-report-table-card">
            <div className="sa-report-table-head">
              <div><h4>Individual student reports</h4><p>{data.pagination.total} students · {reportExam?.title || data.exam?.title}</p></div>
              <label className="sa-report-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this page" /></label>
            </div>
            <div className="sa-report-table-wrap">
              <table className="sa-report-table">
                <thead><tr><th>Rank</th><th>Student</th><th>Class / stream</th><th>Total</th><th>Average</th><th>Grade</th><th>Actions</th></tr></thead>
                <tbody>
                  {visibleReports.map((report) => (
                    <tr key={report.student._id} onClick={() => selectReport(String(report.student._id))}>
                      <td>{report.metrics.classRank ? `#${report.metrics.classRank}` : '—'}</td>
                      <td>
                        <div className="sa-report-student">
                          <span className="sa-report-avatar">{report.student.photoUrl ? <img src={report.student.photoUrl} alt="" /> : report.student.name?.charAt(0)}</span>
                          <span>{report.student.name}<br /><small>{report.student.studentId || 'No admission number'}</small></span>
                        </div>
                      </td>
                      <td>{report.student.className} · {report.student.streamName}</td>
                      <td>{report.metrics.totalMarks}/{report.metrics.maxMarks}</td>
                      <td>{average(report.metrics.percentage)}</td>
                      <td>{report.metrics.overallGrade}</td>
                      <td>
                        <div className="sa-report-actions">
                          <button type="button" onClick={(event) => { event.stopPropagation(); selectReport(String(report.student._id)); }}>
                            <Users size={12} />View
                          </button>
                          <button type="button" className="primary" disabled={issuingStudentId === String(report.student._id)} onClick={(event) => { event.stopPropagation(); void printStudentReport(String(report.student._id)); }} title="Issue a verification code, then print or save the report card as PDF">
                            <Download size={12} />{issuingStudentId === String(report.student._id) ? 'Issuing…' : 'PDF'}
                          </button>
                          <button type="button" onClick={(event) => { event.stopPropagation(); handleEmailReport(String(report.student._id)); }} disabled={!report.student.hasGuardianEmail || sendingStudentId === String(report.student._id)} title={report.student.hasGuardianEmail ? 'Email guardian' : 'No guardian email on file'}>
                            <Mail size={12} />{sendingStudentId === String(report.student._id) ? 'Sending…' : 'Email'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!visibleReports.length && <tr><td className="sa-report-empty" colSpan="7">No students match this search on the current page.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="sa-report-pagination">
              <span>Page {data.pagination.page} of {Math.max(data.pagination.pages, 1)}</span>
              <div className="sa-report-pager">
                <button className="sa-report-page-btn" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}><ChevronLeft size={14} />Previous</button>
                <button className="sa-report-page-btn" onClick={() => setPage((current) => Math.min(data.pagination.pages, current + 1))} disabled={page >= data.pagination.pages}>Next<ChevronRight size={14} /></button>
              </div>
            </div>
          </section>

          {selectedReport && (
            <section className="sa-report-detail">
              <div className="sa-report-detail-head">
                <div><h4>Report card preview · {selectedReport.student.name}</h4><p>Use your active saved template. The same layout is used for generated student reports.</p></div>
                <button className="sa-btn primary" disabled={issuingStudentId === String(selectedReport.student._id)} onClick={() => void printStudentReport(String(selectedReport.student._id))}>
                  <Printer size={15} />{issuingStudentId === String(selectedReport.student._id) ? 'Issuing…' : 'Issue code & print'}
                </button>
              </div>
              <div className="sa-report-document-preview">
                {!templateLoading && <ReportCardDocument template={template} report={selectedReport} exam={reportExam || data.exam} school={options.school} verification={verification} />}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="sa-card sa-report-empty"><AlertCircle size={28} /><p>Select an exam to generate reports and analytics.</p></div>
      )}
    </div>
  );
}
