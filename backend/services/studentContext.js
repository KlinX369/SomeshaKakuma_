const Staff = require('../models/Schema');
const Enrollment = require('../models/Enrollment');
const ClassSubject = require('../models/ClassSubject');
const Result = require('../models/Result');
const Payment = require('../models/Payment');
const Fee = require('../models/Fee');
const Notification = require('../models/Notification');
const Attendance = require('../models/Attendance');
const AssignmentSubmission = require('../models/AssignmentSubmission');

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const fmtKES = (n) => `KES ${Number(n || 0).toLocaleString()}`;

async function buildStudentContext(userId, schoolId) {
  const fallbackSummary = {
    name: 'Student',
    hasFeeRecord: false,
    hasGrades: false,
    hasAssignments: false,
    hasAttendance: false,
    hasNotifications: false,
    subjects: [],
    balance: 0,
    currency: 'KES',
  };

  try {
    // ---- Profile ----
    const staff = await Staff.findOne({ _id: userId, schoolId })
      .populate('classId', 'name')
      .populate('streamId', 'name')
      .lean();

    if (!staff) {
      return { contextBlock: 'Student profile not found.', summary: fallbackSummary };
    }

    // ---- Enrollment + subjects + teachers ----
    const enrollment = await Enrollment.findOne({ studentId: userId }).lean();
    const csIds = enrollment?.enrolledClassSubjectIds || [];

    const classSubjects = csIds.length
      ? await ClassSubject.find({ _id: { $in: csIds }, schoolId })
          .populate('subjectId', 'name code')
          .populate('instructorId', 'name email')
          .populate({
            path: 'classStreamId',
            select: 'name classId',
            populate: { path: 'classId', select: 'name' },
          })
          .lean()
      : [];

    // ---- Fees + payments ----
    const [fee, payments] = await Promise.all([
      Fee.findOne({ studentId: userId, schoolId }).lean(),
      Payment.find({ studentId: userId, schoolId }).sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    const totalPaid = payments
      .filter((p) => p.status === 'success')
      .reduce((s, p) => s + (p.amount || 0), 0);

    // ---- Grades ----
    const results = await Result.find({ studentId: userId, schoolId })
      .populate('examId', 'title subject date maxMarks type status')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    // ---- Attendance ----
    const attendanceDocs = await Attendance.find({
      schoolId,
      'records.studentId': userId,
    })
      .select('records')
      .lean();
    const att = { present: 0, absent: 0, late: 0, excused: 0 };
    attendanceDocs.forEach((doc) => {
      (doc.records || []).forEach((r) => {
        if (String(r.studentId) === String(userId)) {
          const k = String(r.status || '').toLowerCase();
          if (k in att) att[k] += 1;
        }
      });
    });
    const attTotal = att.present + att.absent + att.late + att.excused;
    const attRate = attTotal > 0 ? Math.round(((att.present + att.late) / attTotal) * 100) : 0;

    // ---- Assignments + submissions ----
    const submissions = await AssignmentSubmission.find({ studentId: userId, schoolId })
      .populate({
        path: 'assignmentId',
        select: 'title topicId maxScore dueDate',
        populate: { path: 'topicId', select: 'title' },
      })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    // ---- Notifications ----
    const notifications = await Notification.find({ recipientId: userId, schoolId })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    // ==========================================================
    // ASSEMBLE COMPACT TEXT BLOCK
    // ==========================================================
    const L = [];

    L.push('=== STUDENT PROFILE ===');
    L.push(`Name: ${staff.name || 'Unknown'}`);
    L.push(`Email: ${staff.email || '—'}`);
    if (staff.studentId) L.push(`Admission #: ${staff.studentId}`);
    if (staff.classId?.name) {
      L.push(`Class: ${staff.classId.name}${staff.streamId?.name ? ' ' + staff.streamId.name : ''}`);
    }
    if (staff.dateOfBirth) L.push(`Date of Birth: ${fmtDate(staff.dateOfBirth)}`);
    if (staff.gender) L.push(`Gender: ${staff.gender}`);
    if (staff.guardianName) {
      const rel = staff.guardianRelationship ? ` (${staff.guardianRelationship})` : '';
      const email = staff.guardianEmail ? ` — ${staff.guardianEmail}` : '';
      const phone = staff.guardianPhone ? ` — ${staff.guardianPhone}` : '';
      L.push(`Guardian: ${staff.guardianName}${rel}${email}${phone}`);
    }
    if (staff.admissionDate) L.push(`Enrolled since: ${fmtDate(staff.admissionDate)}`);
    L.push(`Account verified: ${staff.isVerified ? 'yes' : 'no'}`);

    L.push('');
    L.push(`=== SUBJECTS (${classSubjects.length}) ===`);
    if (classSubjects.length === 0) {
      L.push('None on file.');
    } else {
      classSubjects.forEach((cs) => {
        const subj = cs.subjectId?.name || 'Unknown subject';
        const code = cs.subjectId?.code ? ` (${cs.subjectId.code})` : '';
        const teacher = cs.instructorId?.name
          ? ` — Teacher: ${cs.instructorId.name}`
          : ' — Teacher: unassigned';
        L.push(`- ${subj}${code}${teacher}`);
      });
    }

    L.push('');
    L.push('=== FEE STATUS ===');
    if (!fee && payments.length === 0) {
      L.push('No fee record on file.');
    } else {
      if (fee?.academicYear || fee?.term) {
        L.push(`Year/Term: ${fee.academicYear || '—'} / ${fee.term || '—'}`);
      }
      L.push(`Total fees: ${fmtKES(fee?.totalAmount || 0)}`);
      L.push(`Paid so far: ${fmtKES(totalPaid)}`);
      L.push(`Balance: ${fmtKES(Math.max(0, (fee?.totalAmount || 0) - totalPaid))}`);
    }

    L.push('');
    L.push(`=== PAYMENT HISTORY (last ${payments.length}) ===`);
    if (payments.length === 0) {
      L.push('No payments recorded.');
    } else {
      payments.forEach((p, i) => {
        const when = p.paidAt || p.createdAt;
        const receipt = p.mpesaReceiptNumber ? `Receipt ${p.mpesaReceiptNumber}` : 'No receipt';
        L.push(`${i + 1}. ${fmtDate(when)} — ${fmtKES(p.amount)} — ${p.purpose || 'Fees'} — ${p.status} — ${receipt}`);
      });
    }

    L.push('');
    L.push(`=== EXAM RESULTS (last ${results.length}) ===`);
    if (results.length === 0) {
      L.push('No exam results on record.');
    } else {
      results.forEach((r) => {
        const ex = r.examId || {};
        L.push(`${ex.subject || 'Unknown'} — ${ex.title || 'Exam'} — ${r.marksObtained}/${ex.maxMarks || 100} (${r.grade}) — ${fmtDate(ex.date)}`);
      });
    }

    L.push('');
    L.push(`=== ASSIGNMENTS (last ${submissions.length}) ===`);
    if (submissions.length === 0) {
      L.push('No assignment activity on record.');
    } else {
      submissions.forEach((s) => {
        const a = s.assignmentId || {};
        const topic = a.topicId?.title ? ` [${a.topicId.title}]` : '';
        const status = s.status === 'graded'
          ? `Graded ${s.score}/${a.maxScore || '?'}`
          : s.status === 'submitted'
            ? 'Submitted, awaiting grading'
            : s.status;
        const fb = s.feedback ? ` — Feedback: "${String(s.feedback).slice(0, 150)}"` : '';
        const due = a.dueDate ? ` — Due ${fmtDate(a.dueDate)}` : '';
        L.push(`- ${a.title || 'Assignment'}${topic} — ${status}${due}${fb}`);
      });
    }

    L.push('');
    L.push('=== ATTENDANCE SUMMARY ===');
    if (attTotal === 0) {
      L.push('No attendance records on file.');
    } else {
      L.push(`Present: ${att.present} · Absent: ${att.absent} · Late: ${att.late} · Excused: ${att.excused} · Rate: ${attRate}% (${attTotal} sessions)`);
    }

    L.push('');
    L.push(`=== RECENT NOTIFICATIONS (${notifications.length}) ===`);
    if (notifications.length === 0) {
      L.push('No notifications on file.');
    } else {
      notifications.forEach((n) => {
        const tag = n.isRead ? '[read]' : '[unread]';
        const msg = n.message ? ` — ${String(n.message).slice(0, 120)}` : '';
        L.push(`- ${tag} ${n.title || 'Notification'}${msg} — ${fmtDate(n.createdAt)}`);
      });
    }

    return {
      contextBlock: L.join('\n'),
      summary: {
        name: staff.name || 'Student',
        hasFeeRecord: Boolean(fee || payments.length),
        hasGrades: results.length > 0,
        hasAssignments: submissions.length > 0,
        hasAttendance: attTotal > 0,
        hasNotifications: notifications.length > 0,
        subjects: classSubjects.map((cs) => cs.subjectId?.name).filter(Boolean),
        balance: fee ? Math.max(0, (fee.totalAmount || 0) - totalPaid) : 0,
        currency: fee?.currency || 'KES',
      },
    };
  } catch (err) {
    console.error('[STUDENT CONTEXT ERROR]', err);
    return { contextBlock: 'Student data temporarily unavailable.', summary: fallbackSummary };
  }
}

module.exports = { buildStudentContext };