import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

const formatDate = (value) => value
  ? new Date(value).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
  : '—';

const valueForField = (key, report, exam, config) => {
  const student = report?.student || {};
  const metrics = report?.metrics || {};
  const attendance = metrics.attendance || {};
  const values = {
    studentName: student.name,
    admissionNumber: student.studentId,
    className: student.className,
    streamName: student.streamName,
    gender: student.gender,
    dateOfBirth: formatDate(student.dateOfBirth),
    guardianName: student.guardianName,
    session: [exam?.academicYear, exam?.term].filter(Boolean).join(' · '),
    totalMarks: `${metrics.totalMarks || 0}`,
    maxMarks: `${metrics.maxMarks || 0}`,
    percentage: `${metrics.percentage || 0}%`,
    overallGrade: metrics.overallGrade,
    classRank: metrics.classRank ? `#${metrics.classRank}` : '—',
    streamRank: metrics.streamRank ? `#${metrics.streamRank}` : '—',
    attendanceRate: `${attendance.rate || 0}%`,
    presentDays: attendance.present || 0,
    absentDays: attendance.absent || 0,
  };
  return values[key] ?? config[key] ?? '—';
};

export default function ReportCardDocument({
  template,
  report,
  exam,
  school,
  onFieldDragStart,
  onFieldDragEnd,
  onFieldDrop,
  verification,
}) {
  const [verificationQrState, setVerificationQrState] = useState({ url: '', data: '' });
  const verificationUrl = verification?.verificationUrl || (
    verification?.verificationCode
      ? `${window.location.origin}/?verify=${encodeURIComponent(verification.verificationCode)}`
      : ''
  );
  const verificationQr = verification?.qrCode || (
    verificationQrState.url === verificationUrl ? verificationQrState.data : ''
  );
  useEffect(() => {
    let active = true;
    if (verification?.qrCode || !verificationUrl) return () => { active = false; };
    QRCode.toDataURL(verificationUrl, { width: 110, margin: 1, errorCorrectionLevel: 'M' })
      .then((dataUrl) => { if (active) setVerificationQrState({ url: verificationUrl, data: dataUrl }); })
      .catch((error) => console.error('[REPORT QR GENERATION ERROR]', error));
    return () => { active = false; };
  }, [verification?.qrCode, verificationUrl]);
  if (!template || !report) return null;
  const config = template.config || {};
  const primaryColor = config.primaryColor || '#182235';
  const accentColor = config.accentColor || '#c4a64f';
  const logoUrl = config.logoUrl || school?.logo;
  const examTitle = config.examTitleOverride || exam?.title || 'Academic report';
  const columns = (template.sections || []).find((section) => section.kind === 'scores')?.columns || [];
  const visibleColumns = columns.filter((column) => column.visible !== false);

  return (
    <article
      className="report-card-document"
      style={{
        '--report-primary': primaryColor,
        '--report-accent': accentColor,
        '--report-paper': config.paperColor || '#ffffff',
      }}
    >
      <header className="report-card-heading">
        {config.showLogo !== false && (
          <div className="report-card-crest">
            {logoUrl ? <img src={logoUrl} alt="School crest" /> : <span>{(config.schoolName || school?.name || 'S').charAt(0)}</span>}
          </div>
        )}
        <div className="report-card-school">
          <h1>{config.schoolName || school?.name || 'SomeshaKakuma School'}</h1>
          <p>{config.address || school?.address || ''}</p>
          <p>{[config.phone || school?.phone, config.email].filter(Boolean).join(' · ')}</p>
          {(config.motto || school?.motto) && <em>{config.motto || school.motto}</em>}
        </div>
      </header>

      <div className="report-card-title-band">
        <strong>{config.reportTitle || 'REPORT CARD'}</strong>
        <span>{examTitle} · {exam?.academicYear || ''} {exam?.term || ''}</span>
      </div>

      {(template.sections || []).map((section) => {
        if (section.kind === 'scores') {
          return (
            <section className="report-card-section" key={section.id}>
              <h2>{section.title}</h2>
              <div className="report-card-table-wrap">
                <table className="report-card-scores">
                  <thead>
                    <tr>
                      <th>#</th>
                      {visibleColumns.map((column) => <th key={column.key}>{column.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(report.scores || []).map((score, index) => (
                      <tr key={`${score.subjectId || score.subject}-${index}`}>
                        <td>{index + 1}</td>
                        {visibleColumns.map((column) => (
                          <td key={column.key}>
                            {column.key === 'subject' ? score.subject
                              : column.key === 'marks' ? score.marks
                                : column.key === 'maxMarks' ? score.maxMarks
                                  : column.key === 'percentage' ? `${score.percentage}%`
                                    : column.key === 'grade' ? score.grade || '—'
                                      : score.points}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {!report.scores?.length && <tr><td colSpan={visibleColumns.length + 1}>No marks have been recorded.</td></tr>}
                  </tbody>
                  {report.scores?.length > 0 && (
                    <tfoot>
                      <tr>
                        <th />
                        {visibleColumns.map((column) => (
                          <th key={column.key}>
                            {column.key === 'subject' ? 'Grand total'
                              : column.key === 'marks' ? report.metrics?.totalMarks || 0
                                : column.key === 'maxMarks' ? report.metrics?.maxMarks || 0
                                  : ''}
                          </th>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          );
        }

        if (section.kind === 'metrics' && config.showMetrics === false) return null;
        if (section.kind === 'attendance' && config.showAttendance === false) return null;
        if (section.kind === 'signatures' && config.showSignatures === false) return null;

        return (
          <section className={`report-card-section report-card-section-${section.kind || 'fields'}`} key={section.id}>
            <h2>{section.title}</h2>
            {section.kind === 'metrics' ? (
              <div className="report-card-metrics">
                {(section.cells || []).map((cell) => (
                  <div
                    className="report-card-metric-group"
                    key={cell.id}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => onFieldDrop?.(event, {
                      sectionId: section.id,
                      cellId: cell.id,
                    })}
                  >
                    {(cell.fields || []).map((field, fieldIndex) => (
                      <div
                        className="report-card-metric"
                        key={`${field.key}-${fieldIndex}`}
                        draggable={Boolean(onFieldDragStart)}
                        onDragStart={(event) => {
                          onFieldDragStart?.({
                            sectionId: section.id,
                            cellId: cell.id,
                            index: fieldIndex,
                          });
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', field.key);
                        }}
                        onDragEnd={() => onFieldDragEnd?.()}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => onFieldDrop?.(event, {
                          sectionId: section.id,
                          cellId: cell.id,
                          index: fieldIndex,
                        })}
                      >
                        <strong>{valueForField(field.key, report, exam, config)}</strong>
                        <span>{field.label}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : section.kind === 'attendance' ? (
              <div className="report-card-attendance">
                <span>Recorded days: {report.metrics?.attendance?.total || 0}</span>
                <span>Present: {report.metrics?.attendance?.present || 0}</span>
                <span>Absent: {report.metrics?.attendance?.absent || 0}</span>
                <span>Attendance: {report.metrics?.attendance?.rate || 0}%</span>
              </div>
            ) : section.kind === 'remarks' ? (
              <div className="report-card-remarks">
                <p><b>Class teacher:</b> {config.classTeacherRemark || '—'}</p>
                <p><b>Principal:</b> {config.principalRemark || '—'}</p>
              </div>
            ) : section.kind === 'signatures' ? (
              <div className="report-card-signatures">
                <div><span>{config.classTeacherName || 'Class teacher'}</span><small>CLASS TEACHER</small></div>
                <div><span>{config.examControllerName || 'Exam controller'}</span><small>EXAM CONTROLLER</small></div>
                <div><span>{config.principalName || 'Principal'}</span><small>PRINCIPAL</small></div>
              </div>
            ) : (
              <div className="report-card-fields">
                {(section.cells || []).map((cell) => (
                  <div
                    className="report-card-cell"
                    key={cell.id}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => onFieldDrop?.(event, {
                      sectionId: section.id,
                      cellId: cell.id,
                    })}
                  >
                    {(cell.fields || []).map((field, fieldIndex) => (
                      <div
                        className="report-card-field"
                        key={`${cell.id}-${field.key}-${fieldIndex}`}
                        draggable={Boolean(onFieldDragStart)}
                        onDragStart={(event) => {
                          onFieldDragStart?.({
                            sectionId: section.id,
                            cellId: cell.id,
                            index: fieldIndex,
                          });
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', field.key);
                        }}
                        onDragEnd={() => onFieldDragEnd?.()}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => onFieldDrop?.(event, {
                          sectionId: section.id,
                          cellId: cell.id,
                          index: fieldIndex,
                        })}
                      >
                        <span>{field.label}</span>
                        <strong>{valueForField(field.key, report, exam, config)}</strong>
                      </div>
                    ))}
                  </div>
                ))}
                {config.showStudentPhoto !== false && section.id === template.sections?.[0]?.id && report.student?.photoUrl && (
                  <img className="report-card-student-photo" src={report.student.photoUrl} alt={`${report.student.name} portrait`} />
                )}
              </div>
            )}
          </section>
        );
      })}

      {config.showAttendance !== false && !(template.sections || []).some((section) => section.kind === 'attendance') && (
        <section className="report-card-section">
          <h2>ATTENDANCE</h2>
          <div className="report-card-attendance">
            <span>Recorded days: {report.metrics?.attendance?.total || 0}</span>
            <span>Present: {report.metrics?.attendance?.present || 0}</span>
            <span>Absent: {report.metrics?.attendance?.absent || 0}</span>
            <span>Attendance: {report.metrics?.attendance?.rate || 0}%</span>
          </div>
        </section>
      )}

      {config.showSignatures !== false && !(template.sections || []).some((section) => section.kind === 'signatures') && (
        <footer className="report-card-signatures">
          <div><span>{config.classTeacherName || 'Class teacher'}</span><small>CLASS TEACHER</small></div>
          <div><span>{config.examControllerName || 'Exam controller'}</span><small>EXAM CONTROLLER</small></div>
          <div><span>{config.principalName || 'Principal'}</span><small>PRINCIPAL</small></div>
        </footer>
      )}
      <div className="report-card-footer">
        <span>{config.schoolName || school?.name || 'SomeshaKakuma'} · {exam?.academicYear || ''}</span>
        <span>Generated {formatDate(verification?.issuedAt || new Date())}</span>
      </div>
      {verification?.verificationCode && (
        <div className="report-card-verification">
          {verificationQr && <img src={verificationQr} alt="QR code to verify this report card" />}
          <div>
            <strong>Verify this document</strong>
            <span>Reference: {verification.verificationCode}</span>
            <small>Scan the QR code or enter the reference on the school website.</small>
          </div>
        </div>
      )}
    </article>
  );
}
