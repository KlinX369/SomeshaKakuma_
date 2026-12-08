import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, GraduationCap, LogOut, Menu, PlayCircle, Award, X } from 'lucide-react';
import QRCode from 'qrcode';
import { secureFetch } from '../../auth/authApi';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

function CertificateCard({ certificate }) {
  const [qr, setQr] = useState('');
  const template = certificate.snapshot?.template || {};
  const body = String(template.bodyText || '')
    .replaceAll('{learnerName}', certificate.snapshot?.learnerName || '')
    .replaceAll('{courseTitle}', certificate.snapshot?.courseTitle || '');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(certificate.verificationUrl, { width: 140, margin: 1 })
      .then((value) => { if (active) setQr(value); })
      .catch((error) => console.error('Certificate QR generation failed.', error));
    return () => { active = false; };
  }, [certificate.verificationUrl]);

  return (
    <article className="individual-certificate" style={{
      '--certificate-primary': template.primaryColor || '#174d37',
      '--certificate-accent': template.accentColor || '#c79a43',
    }}>
      <div className="certificate-top">
        {template.logoUrl && <img src={template.logoUrl} alt="Certificate issuer logo" />}
        <span>VERIFIED COURSE CERTIFICATE</span>
      </div>
      <h2>{template.titleText || 'Certificate of Completion'}</h2>
      <p>{body}</p>
      <strong>{certificate.snapshot?.learnerName}</strong>
      <h3>{certificate.snapshot?.courseTitle}</h3>
      <div className="certificate-bottom">
        <div>
          <span>Issued {new Date(certificate.issuedAt).toLocaleDateString()}</span>
          <code>{certificate.verificationCode}</code>
          <small>{template.issuerName || 'SomeshaKakuma'}</small>
        </div>
        {qr && <img className="certificate-qr" src={qr} alt="Scan to verify this certificate" />}
      </div>
      <button className="individual-button secondary print-button" onClick={() => window.print()} type="button">Print / Save PDF</button>
    </article>
  );
}

export default function IndividualDashboard() {
  const [user] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  });
  const [section, setSection] = useState('catalog');
  const [courses, setCourses] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [course, setCourse] = useState(null);
  const [activeLessonId, setActiveLessonId] = useState('');
  const [lessonAnswer, setLessonAnswer] = useState('');
  const [fileAsset, setFileAsset] = useState({ lessonId: '', url: '' });
  const [payment, setPayment] = useState(null);
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const loadCatalog = useCallback(async () => {
    const [catalog, issued] = await Promise.all([
      requestJson('/api/individual-learning/courses'),
      requestJson('/api/individual-learning/certificates'),
    ]);
    setCourses(catalog.courses || []);
    setCertificates(issued.certificates || []);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadCatalog).catch((loadError) => setError(loadError.message));
  }, [loadCatalog]);

  const openCourse = async (courseId) => {
    setError('');
    setNotice('');
    setCourse(null);
    try {
      const data = await requestJson(`/api/individual-learning/courses/${encodeURIComponent(courseId)}`);
      setCourse(data);
      setActiveLessonId(data.lessons?.[0]?.id || '');
      setLessonAnswer('');
      setPayment(data.pendingPayment || null);
      setSection('course');
    } catch (courseError) {
      setError(courseError.message);
    }
  };

  const refreshCourse = async () => {
    if (course?.course?.id) await openCourse(course.course.id);
    await loadCatalog();
  };

  const selectedLesson = useMemo(
    () => course?.lessons?.find((lesson) => lesson.id === activeLessonId) || null,
    [course, activeLessonId]
  );
  const fileUrl = fileAsset.lessonId === selectedLesson?.id ? fileAsset.url : '';

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (!selectedLesson?.fileUrl) return () => { active = false; };
    secureFetch(selectedLesson.fileUrl)
      .then(async (response) => {
        if (!response.ok) throw new Error('Course file could not be loaded.');
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setFileAsset({ lessonId: selectedLesson.id, url: objectUrl });
      })
      .catch((fileError) => {
        if (active) setError(fileError.message);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedLesson?.fileUrl, selectedLesson?.id]);

  const paymentId = payment?.paymentId;
  useEffect(() => {
    if (!paymentId) return undefined;
    let active = true;
    let attempts = 0;
    let timer;
    const poll = async () => {
      attempts += 1;
      try {
        const status = await requestJson(
          `/api/individual-learning/certificate-payments/${encodeURIComponent(paymentId)}/status`
        );
        if (!active) return;
        setPayment((current) => ({ ...current, ...status }));
        if (status.certificate) {
          setNotice('Payment confirmed. Your certificate is ready.');
          await loadCatalog();
          return;
        }
        if (status.status === 'failed' || status.status === 'review') {
          setError(status.message || 'Payment needs attention. Contact support before trying again.');
          return;
        }
      } catch (pollError) {
        if (active) setError(pollError.message);
      }
      if (active && attempts < 60) timer = window.setTimeout(poll, 3000);
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [paymentId, loadCatalog]);

  const enroll = async (courseId) => {
    setBusy(true);
    setError('');
    try {
      await requestJson(`/api/individual-learning/courses/${encodeURIComponent(courseId)}/enroll`, { method: 'POST' });
      await loadCatalog();
      await openCourse(courseId);
    } catch (enrollError) {
      setError(enrollError.message);
    } finally {
      setBusy(false);
    }
  };

  const completeLesson = async () => {
    if (!course?.course?.id || !selectedLesson) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer: lessonAnswer }),
        }
      );
      await refreshCourse();
      setLessonAnswer('');
      setNotice('Lesson marked complete.');
    } catch (progressError) {
      setError(progressError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitAssignment = async (assignmentId, answer) => {
    if (!course?.course?.id) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/assignments/${encodeURIComponent(assignmentId)}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer }),
        }
      );
      await refreshCourse();
      setNotice('Assignment submitted for grading.');
    } catch (submissionError) {
      setError(submissionError.message);
    } finally {
      setBusy(false);
    }
  };

  const payForCertificate = async (event) => {
    event.preventDefault();
    if (!course?.course?.id) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const started = await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/certificate-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone }),
        }
      );
      setPayment({ ...started, status: 'pending' });
      setNotice(started.message || 'Approve the M-Pesa prompt on your phone.');
    } catch (paymentError) {
      setError(paymentError.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.assign('/login');
  };

  const activeSectionTitle = section === 'catalog'
    ? 'Course catalog'
    : section === 'my-courses'
      ? 'My learning'
      : section === 'certificates'
        ? 'Certificates'
        : course?.course?.title || 'Course';

  return (
    <div className="individual-page">
      <style>{styles}</style>
      {sidebarOpen && <button className="individual-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
      <aside className={`individual-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="individual-brand"><GraduationCap size={24} /><span>Somesha<span>Kakuma</span></span></div>
        <nav>
          <button className={section === 'catalog' ? 'active' : ''} onClick={() => { setSection('catalog'); setCourse(null); setSidebarOpen(false); }}><BookOpen size={17} /> Course catalog</button>
          <button className={section === 'my-courses' ? 'active' : ''} onClick={() => { setSection('my-courses'); setCourse(null); setSidebarOpen(false); }}><PlayCircle size={17} /> My learning</button>
          <button className={section === 'certificates' ? 'active' : ''} onClick={() => { setSection('certificates'); setCourse(null); setSidebarOpen(false); }}><Award size={17} /> Certificates</button>
        </nav>
        <div className="individual-account">
          <span>{user.name || 'Individual learner'}</span>
          <small>{user.email}</small>
          <button onClick={logout}><LogOut size={15} /> Sign out</button>
        </div>
      </aside>

      <main className="individual-main">
        <header className="individual-header">
          <button className="individual-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={21} /></button>
          <div><small>INDIVIDUAL LEARNING</small><h1>{activeSectionTitle}</h1></div>
          <span className="individual-greeting">Welcome, {user.name || 'learner'}</span>
        </header>
        {(error || notice) && <div className={error ? 'individual-alert error' : 'individual-alert'} role="status">{error || notice}<button onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss"><X size={15} /></button></div>}

        {section === 'course' && course && (
          <section className="individual-course-view">
            <button className="individual-back" onClick={() => { setSection('my-courses'); setCourse(null); }}>← Back to courses</button>
            <div className="individual-course-heading">
              <div><span className="individual-tag">{course.course.category || course.course.level}</span><h2>{course.course.title}</h2><p>{course.course.description}</p></div>
              <div className="individual-progress"><strong>{course.course.progressPercent}%</strong><span>course completion</span><div><i style={{ width: `${course.course.progressPercent}%` }} /></div></div>
            </div>
            <div className="individual-learning-grid">
              <aside className="individual-content-list">
                <h3>Course content</h3>
                {course.lessons.map((lesson, index) => (
                  <button key={lesson.id} className={activeLessonId === lesson.id ? 'selected' : ''} onClick={() => { setActiveLessonId(lesson.id); setLessonAnswer(''); }}>
                    <span>{lesson.completed ? <CheckCircle2 size={17} /> : <PlayCircle size={17} />}</span>
                    <span>{index + 1}. {lesson.title}<small>{lesson.kind.toUpperCase()}</small></span>
                  </button>
                ))}
                {!course.lessons.length && <p>No published lessons are available.</p>}
              </aside>
              <div className="individual-lesson-panel">
                {selectedLesson ? (
                  <>
                    <div className="individual-lesson-title"><span>LESSON</span><h3>{selectedLesson.title}</h3><p>{selectedLesson.description}</p></div>
                    {selectedLesson.kind === 'text' && <article className="individual-text-content">{selectedLesson.content}</article>}
                    {selectedLesson.kind === 'link' && <a className="individual-button" href={selectedLesson.externalUrl} target="_blank" rel="noreferrer">Open lesson resource</a>}
                    {selectedLesson.kind === 'pdf' && (fileUrl ? <iframe className="individual-pdf" title={selectedLesson.title} src={fileUrl} /> : <p>Loading PDF…</p>)}
                    {selectedLesson.kind === 'video' && (fileUrl ? <video className="individual-video" controls src={fileUrl} /> : <p>Loading video…</p>)}
                    {selectedLesson.completionQuestion ? (
                      <div className="individual-completion-check">
                        <label>{selectedLesson.completionQuestion}
                          <input value={lessonAnswer} onChange={(event) => setLessonAnswer(event.target.value)} maxLength={200} disabled={selectedLesson.completed} />
                        </label>
                        <button className="individual-button" onClick={completeLesson} disabled={busy || selectedLesson.completed || !lessonAnswer.trim()}>
                          {selectedLesson.completed ? 'Lesson completed' : 'Check answer and complete lesson'}
                        </button>
                      </div>
                    ) : (
                      <p className="individual-check-pending">The administrator must configure a completion check for this lesson before progress can be recorded.</p>
                    )}
                  </>
                ) : <p>Select a lesson to start learning.</p>}
              </div>
            </div>
            <section className="individual-assignments">
              <h3>Assignments</h3>
              {course.assignments.map((assignment) => <AssignmentCard key={assignment.id} assignment={assignment} busy={busy} onSubmit={submitAssignment} />)}
              {!course.assignments.length && <p>This course has no assignments.</p>}
            </section>
            <section className="individual-certificate-checkout">
              <div><span>COURSE CERTIFICATE</span><h3>Earn your certificate</h3><p>Complete every lesson and pass all required assignments. The certificate fee is paid securely through M-Pesa.</p></div>
              <form onSubmit={payForCertificate}>
                <strong>KES {Number(course.course.certificateFee || 0).toLocaleString()}</strong>
                <input aria-label="M-Pesa phone number" placeholder="07XX XXX XXX" value={phone} onChange={(event) => setPhone(event.target.value)} required />
                <button className="individual-button" disabled={busy || !course.completionEligible || payment?.status === 'pending'}>
                  {!course.completionEligible ? 'Complete course to unlock' : 'Pay certificate fee'}
                </button>
                {payment?.status === 'pending' && <small>Waiting for M-Pesa confirmation…</small>}
                {payment?.certificate && <small>Certificate issued: {payment.certificate.verificationCode}</small>}
              </form>
            </section>
            {payment?.certificate && <CertificateCard certificate={payment.certificate} />}
          </section>
        )}

        {(section === 'catalog' || section === 'my-courses') && (
          <section className="individual-course-catalog">
            <div className="individual-section-head">
              <div><h2>{section === 'catalog' ? 'Explore available courses' : 'Continue your learning'}</h2><p>Enroll in a course to access its lessons, materials, and assignments.</p></div>
              <button onClick={() => loadCatalog().catch((loadError) => setError(loadError.message))}>Refresh</button>
            </div>
            <div className="individual-course-grid">
              {courses.filter((item) => section === 'catalog' || item.enrollmentId).map((item) => (
                <article className="individual-course-card" key={item.id}>
                  <span className="individual-tag">{item.category || item.level}</span>
                  <h3>{item.title}</h3><p>{item.description}</p>
                  <div className="individual-course-meta"><span>{item.lessonCount} lessons</span><span>{item.assignmentCount} assignments</span></div>
                  {item.enrollmentId && <div className="individual-card-progress"><span>{item.progressPercent}% complete</span><div><i style={{ width: `${item.progressPercent}%` }} /></div></div>}
                  {item.enrollmentId
                    ? <button className="individual-button" onClick={() => openCourse(item.id)}>Continue course</button>
                    : <button className="individual-button" onClick={() => enroll(item.id)} disabled={busy}>Enroll for free</button>}
                </article>
              ))}
            </div>
            {courses.length === 0 && <div className="individual-empty">No courses are published yet. Please check back soon.</div>}
            {section === 'my-courses' && courses.length > 0 && !courses.some((item) => item.enrollmentId) && <div className="individual-empty">You have not enrolled in a course yet.</div>}
          </section>
        )}

        {section === 'certificates' && (
          <section className="individual-course-catalog">
            <div className="individual-section-head"><div><h2>Your certificates</h2><p>Each certificate includes a QR code that links to its public authenticity check.</p></div></div>
            {certificates.length
              ? <div className="individual-certificate-grid">{certificates.map((certificate) => <CertificateCard key={certificate.id} certificate={certificate} />)}</div>
              : <div className="individual-empty">Certificates for completed courses will appear here after payment confirmation.</div>}
          </section>
        )}
      </main>
    </div>
  );
}

function AssignmentCard({ assignment, busy, onSubmit }) {
  const [answer, setAnswer] = useState(assignment.submission?.answer || '');
  const passed = assignment.submission?.passed;
  return (
    <article className="individual-assignment">
      <div><b>{assignment.title}</b><span>{assignment.isRequired ? 'Required' : 'Optional'} · Pass mark {assignment.passMark}/{assignment.maxScore}</span><p>{assignment.instructions}</p></div>
      {assignment.submission?.status === 'graded' && (
        <p className={passed ? 'assignment-result passed' : 'assignment-result'}>
          Score: {assignment.submission.score}/{assignment.maxScore}. {assignment.submission.feedback || (passed ? 'Passed.' : 'You may submit a new attempt.')}
        </p>
      )}
      {assignment.submission?.status === 'submitted' && <p className="assignment-result">Submitted for grading.</p>}
      {!passed && assignment.submission?.status !== 'submitted' && (
        <form onSubmit={(event) => { event.preventDefault(); onSubmit(assignment.id, answer); }}>
          <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={20000} required placeholder="Write your assignment response" />
          <button className="individual-button" disabled={busy}>Submit for grading</button>
        </form>
      )}
    </article>
  );
}

const styles = `
.individual-page{min-height:100vh;background:#f4f7f5;color:#17231b;font-family:Inter,system-ui,sans-serif;display:flex}
.individual-sidebar{width:250px;flex-shrink:0;background:#123d2e;color:#fff;display:flex;flex-direction:column;justify-content:space-between;padding:24px 16px;min-height:100vh}
.individual-brand{display:flex;gap:10px;align-items:center;font-size:17px;font-weight:800;padding:0 10px 28px}.individual-brand>span>span{color:#8ed1a7}
.individual-sidebar nav{display:grid;gap:7px}.individual-sidebar nav button,.individual-account button{border:0;border-radius:10px;background:transparent;color:#d5e6db;padding:12px;display:flex;align-items:center;gap:11px;text-align:left;cursor:pointer;font:inherit}.individual-sidebar nav button.active,.individual-sidebar nav button:hover{background:#ffffff18;color:#fff}
.individual-account{display:grid;gap:6px;border-top:1px solid #ffffff24;padding:20px 8px 0}.individual-account>span{font-weight:750}.individual-account small{color:#bdd2c3;overflow-wrap:anywhere}.individual-account button{padding-left:0;margin-top:8px}
.individual-main{min-width:0;flex:1;padding:0 34px 48px}.individual-header{min-height:100px;border-bottom:1px solid #e1e9e3;display:flex;align-items:center;gap:14px}.individual-header small,.individual-lesson-title>span,.individual-certificate-checkout>div>span{font-size:10px;letter-spacing:.13em;color:#62806b;font-weight:800}.individual-header h1{font-size:24px;margin:4px 0 0}.individual-greeting{margin-left:auto;color:#66776a;font-size:13px}.individual-menu{display:none;border:0;background:none;color:inherit}.individual-alert{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:20px 0;padding:13px 15px;border-radius:10px;background:#e8f4eb;color:#1c603b}.individual-alert.error{background:#fff1ed;color:#9e3320}.individual-alert button{border:0;background:none;color:inherit;cursor:pointer}
.individual-section-head{display:flex;justify-content:space-between;align-items:center;margin:26px 0 18px}.individual-section-head h2{margin:0 0 6px;font-size:22px}.individual-section-head p,.individual-course-heading p{color:#6b786d;margin:0}.individual-section-head>button,.individual-back{border:1px solid #d6e0d8;border-radius:9px;background:#fff;padding:9px 13px;color:#315b40;cursor:pointer}
.individual-course-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}.individual-course-card{background:#fff;border:1px solid #e2e9e3;border-radius:15px;padding:20px;box-shadow:0 5px 18px #183a2110;display:flex;flex-direction:column;min-height:235px}.individual-tag{display:inline-flex;width:max-content;background:#eaf4ed;color:#347147;border-radius:99px;padding:5px 9px;font-size:11px;font-weight:700}.individual-course-card h3{margin:14px 0 7px;font-size:18px}.individual-course-card p{color:#6c786f;font-size:13px;line-height:1.55;flex:1}.individual-course-meta{display:flex;gap:12px;color:#748078;font-size:11px;margin:8px 0 14px}.individual-card-progress,.individual-progress>div{height:7px;border-radius:10px;background:#e9eee9;overflow:hidden}.individual-card-progress{margin:0 0 14px}.individual-card-progress span{display:block;font-size:11px;margin-bottom:7px;color:#586c5d}.individual-card-progress i,.individual-progress i{height:100%;display:block;background:#318452;border-radius:10px}
.individual-button{display:inline-flex;justify-content:center;align-items:center;border:0;border-radius:9px;background:#17653e;color:#fff;padding:11px 15px;text-decoration:none;font:inherit;font-size:13px;font-weight:750;cursor:pointer}.individual-button:disabled{opacity:.55;cursor:not-allowed}.individual-button.secondary{border:1px solid #d4dfd6;color:#285d3b;background:#fff}.individual-empty{margin-top:24px;padding:36px 20px;text-align:center;border:1px dashed #cbd9ce;border-radius:14px;color:#708074;background:#fff}
.individual-course-view{max-width:1120px;margin:22px auto}.individual-back{margin-bottom:20px}.individual-course-heading{display:flex;justify-content:space-between;gap:30px;align-items:center;background:#fff;padding:24px;border:1px solid #e1e9e3;border-radius:16px}.individual-course-heading h2{font-size:28px;margin:10px 0}.individual-progress{min-width:190px;display:grid;gap:5px;text-align:right}.individual-progress strong{font-size:27px;color:#24683e}.individual-progress span{font-size:11px;color:#6b786d}.individual-progress>div{margin-top:6px}.individual-learning-grid{display:grid;grid-template-columns:280px 1fr;gap:18px;margin-top:18px}.individual-content-list,.individual-lesson-panel,.individual-assignments,.individual-certificate-checkout{background:#fff;border:1px solid #e2e9e3;border-radius:15px;padding:20px}.individual-content-list h3,.individual-assignments h3{margin:0 0 14px}.individual-content-list>button{width:100%;display:flex;gap:10px;text-align:left;border:0;border-radius:9px;background:transparent;padding:11px 8px;color:#46564a;cursor:pointer}.individual-content-list>button.selected{background:#edf5ef;color:#1d6b3b}.individual-content-list>button>span:first-child{padding-top:2px}.individual-content-list>button small{display:block;color:#8b968d;font-size:9px;margin-top:3px}.individual-lesson-panel{min-height:320px}.individual-lesson-title h3{font-size:21px;margin:6px 0}.individual-lesson-title p{color:#718075}.individual-text-content{white-space:pre-wrap;line-height:1.7;color:#36453a;padding:15px;background:#f8faf8;border-radius:10px;margin:15px 0}.individual-pdf,.individual-video{width:100%;height:440px;border:1px solid #e1e7e2;border-radius:10px;margin:12px 0}.individual-video{height:auto;max-height:520px;background:#101813}.individual-assignments{margin-top:18px}.individual-assignment{border-top:1px solid #edf0ed;padding:16px 0}.individual-assignment>div>span{display:block;color:#748078;font-size:11px;margin:5px 0}.individual-assignment p{color:#6c786f;font-size:13px;white-space:pre-wrap}.individual-assignment textarea{width:100%;min-height:110px;box-sizing:border-box;padding:12px;border:1px solid #d9e2db;border-radius:9px;font:inherit}.individual-assignment form{display:grid;gap:10px}.assignment-result.passed{color:#217642;font-weight:700}
.individual-certificate-checkout{display:flex;align-items:center;justify-content:space-between;gap:25px;margin-top:18px;background:#f0f7f1}.individual-certificate-checkout h3{margin:6px 0}.individual-certificate-checkout p{max-width:580px;color:#6e7c71;font-size:13px}.individual-certificate-checkout form{display:grid;min-width:210px;gap:8px}.individual-certificate-checkout form strong{font-size:21px}.individual-certificate-checkout input{border:1px solid #d3dfd5;border-radius:8px;padding:10px;font:inherit}.individual-certificate-checkout small{color:#56745e}
.individual-certificate-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px}.individual-certificate{position:relative;background:#fff;border:8px double var(--certificate-accent);padding:30px;text-align:center;min-height:300px;box-sizing:border-box;color:#23372a}.certificate-top{display:flex;justify-content:center;align-items:center;gap:9px;color:#68806c;font-size:9px;letter-spacing:.16em;font-weight:800}.certificate-top img{max-width:65px;max-height:48px;object-fit:contain}.individual-certificate h2{color:var(--certificate-primary);font-family:Georgia,serif;font-size:25px;margin:22px 0 10px}.individual-certificate>p{color:#6c786f;line-height:1.6}.individual-certificate>strong{display:block;font-family:Georgia,serif;font-size:24px;margin:10px}.individual-certificate h3{font-family:Georgia,serif;color:var(--certificate-primary)}.certificate-bottom{display:flex;justify-content:space-between;align-items:end;text-align:left;margin-top:20px}.certificate-bottom>div{display:grid;gap:5px}.certificate-bottom span,.certificate-bottom small{font-size:10px;color:#708074}.certificate-bottom code{font-size:13px;color:var(--certificate-primary);font-weight:800}.certificate-qr{width:70px;height:70px}.print-button{margin-top:16px}
.individual-backdrop{display:none}
@media(max-width:850px){.individual-sidebar{position:fixed;z-index:10;left:-270px;top:0;transition:left .2s}.individual-sidebar.open{left:0}.individual-backdrop{display:block;position:fixed;inset:0;background:#08150eb0;border:0;z-index:9}.individual-menu{display:block}.individual-main{padding:0 18px 36px}.individual-course-heading{align-items:flex-start;flex-direction:column}.individual-progress{width:100%;text-align:left}.individual-learning-grid{grid-template-columns:1fr}.individual-content-list{max-height:300px;overflow:auto}.individual-certificate-checkout{align-items:flex-start;flex-direction:column}.individual-certificate-grid{grid-template-columns:1fr}}
@media print{.individual-sidebar,.individual-header,.individual-alert,.individual-course-catalog,.individual-menu,.individual-back,.individual-assignments,.individual-certificate-checkout,.print-button{display:none!important}.individual-page{background:#fff}.individual-main{padding:0}.individual-certificate{page-break-inside:avoid;box-shadow:none}}
`;
