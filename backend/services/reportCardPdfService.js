const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const PAGE_MARGIN = 42;
const FOOTER_SPACE = 48;

const safeColor = (value, fallback) => (
  typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback
);

const pdfText = (value, fallback = '—') => {
  const text = String(value ?? '')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || fallback;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

function valueForField(key, report, exam, config) {
  const student = report.student || {};
  const metrics = report.metrics || {};
  const attendance = metrics.attendance || {};
  const values = {
    studentName: student.name,
    admissionNumber: student.studentId,
    className: student.className,
    streamName: student.streamName,
    gender: student.gender,
    dateOfBirth: formatDate(student.dateOfBirth),
    guardianName: student.guardianName,
    session: [exam.academicYear, exam.term].filter(Boolean).join(' · '),
    totalMarks: metrics.totalMarks || 0,
    maxMarks: metrics.maxMarks || 0,
    percentage: `${metrics.percentage || 0}%`,
    overallGrade: metrics.overallGrade,
    classRank: metrics.classRank ? `#${metrics.classRank}` : '—',
    streamRank: metrics.streamRank ? `#${metrics.streamRank}` : '—',
    attendanceRate: `${attendance.rate || 0}%`,
    presentDays: attendance.present || 0,
    absentDays: attendance.absent || 0,
  };
  return values[key] ?? config[key] ?? '—';
}

function createPdf({ report, exam, school, template, verification }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
      info: {
        Title: `${pdfText(template?.config?.reportTitle, 'REPORT CARD')} - ${pdfText(report.student?.name, 'Student')}`,
        Author: pdfText(school?.name, 'School'),
        Subject: 'Official student report card',
      },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const config = template?.config || {};
    const primary = safeColor(config.primaryColor, '#182235');
    const accent = safeColor(config.accentColor, '#c4a64f');
    const paper = safeColor(config.paperColor, '#ffffff');
    const left = PAGE_MARGIN;
    const right = doc.page.width - PAGE_MARGIN;
    const width = right - left;
    const contentBottom = doc.page.height - PAGE_MARGIN - FOOTER_SPACE;
    const schoolName = pdfText(config.schoolName || school?.name, 'School');
    const reportTitle = pdfText(config.reportTitle, 'REPORT CARD');
    const examTitle = pdfText(config.examTitleOverride || exam.title, 'Academic report');
    const yearTerm = [exam.academicYear, exam.term].filter(Boolean).map((part) => pdfText(part, '')).join(' ');
    const reportTemplate = template || {};
    const reportSections = Array.isArray(reportTemplate.sections) ? reportTemplate.sections : [];
    const textAt = (text, x, y, options = {}) => {
      const currentY = doc.y;
      doc.text(text, x, y, options);
      doc.y = currentY;
    };

    const drawContinuationHeader = () => {
      doc.rect(0, 0, doc.page.width, doc.page.height).fill(paper);
      doc.rect(0, 0, doc.page.width, 7).fill(accent);
      doc.fillColor(primary).font('Helvetica-Bold').fontSize(12);
      textAt(schoolName, left, 20, { width });
      doc.fillColor('#64748b').font('Helvetica').fontSize(8);
      textAt(`${reportTitle} - continued`, left, 36, { width });
      doc.y = 56;
    };

    const ensureSpace = (height) => {
      if (doc.y + height <= contentBottom) return;
      doc.addPage();
      drawContinuationHeader();
    };

    const sectionHeading = (title) => {
      ensureSpace(32);
      doc.y += 6;
      const headingY = doc.y;
      doc.fillColor(primary).font('Helvetica-Bold').fontSize(10);
      textAt(pdfText(title, 'REPORT DETAILS').toUpperCase(), left, headingY, { width });
      const lineY = headingY + 14;
      doc.moveTo(left, lineY).lineTo(right, lineY).lineWidth(1).stroke(accent);
      doc.y = lineY + 9;
    };

    const drawField = (label, value, x, y, fieldWidth) => {
      doc.fillColor('#64748b').font('Helvetica').fontSize(7);
      textAt(pdfText(label, ''), x, y, {
        width: fieldWidth,
        height: 10,
        ellipsis: true,
      });
      doc.fillColor('#172033').font('Helvetica-Bold').fontSize(9);
      textAt(pdfText(value), x, y + 11, {
        width: fieldWidth,
        height: 13,
        ellipsis: true,
      });
      doc.moveTo(x, y + 28).lineTo(x + fieldWidth, y + 28).lineWidth(0.4).stroke('#cbd5e1');
    };

    const drawFields = (section) => {
      const columns = (section.cells || []).map((cell) => cell.fields || []).filter((fields) => fields.length);
      if (!columns.length) return;
      const columnWidth = (width - 22 * Math.max(0, columns.length - 1)) / columns.length;
      const rowCount = Math.max(...columns.map((fields) => fields.length));
      ensureSpace(Math.min(rowCount, 3) * 38 + 22);
      sectionHeading(section.title);
      for (let row = 0; row < rowCount; row += 1) {
        ensureSpace(38);
        const rowY = doc.y;
        columns.forEach((fields, columnIndex) => {
          const field = fields[row];
          if (!field) return;
          const x = left + columnIndex * (columnWidth + 22);
          drawField(field.label, valueForField(field.key, report, exam, config), x, rowY, columnWidth);
        });
        doc.y = rowY + 38;
      }
    };

    const drawMetrics = (section) => {
      const fields = (section.cells || []).flatMap((cell) => cell.fields || []);
      if (!fields.length) return;
      sectionHeading(section.title);
      const gap = 8;
      const columnCount = Math.min(fields.length, 4);
      const cardWidth = (width - gap * (columnCount - 1)) / columnCount;
      for (let start = 0; start < fields.length; start += 4) {
        ensureSpace(50);
        const rowY = doc.y;
        fields.slice(start, start + 4).forEach((field, column) => {
          const x = left + column * (cardWidth + gap);
          doc.roundedRect(x, rowY, cardWidth, 42, 4).fillAndStroke('#f8fafc', primary);
          doc.rect(x, rowY, cardWidth, 4).fill(accent);
          doc.fillColor(primary).font('Helvetica-Bold').fontSize(12);
          textAt(pdfText(valueForField(field.key, report, exam, config)), x + 5, rowY + 10, {
            width: cardWidth - 10,
            height: 14,
            align: 'center',
            ellipsis: true,
          });
          doc.fillColor('#64748b').font('Helvetica').fontSize(7);
          textAt(pdfText(field.label, ''), x + 5, rowY + 27, {
            width: cardWidth - 10,
            height: 10,
            align: 'center',
            ellipsis: true,
          });
        });
        doc.y = rowY + 50;
      }
    };

    const drawScores = (section) => {
      const columns = (section.columns || []).filter((column) => column.visible !== false);
      const visibleColumns = columns.length ? columns : [
        { key: 'subject', label: 'Subject' },
        { key: 'marks', label: 'Marks' },
        { key: 'maxMarks', label: 'Max' },
        { key: 'grade', label: 'Grade' },
      ];
      const weights = visibleColumns.map((column) => (
        column.key === 'subject' ? 0.38 : 0.62 / Math.max(1, visibleColumns.length - 1)
      ));
      const columnWidths = weights.map((weight) => width * weight);
      const rowHeight = 24;
      sectionHeading(section.title);

      const drawTableHeader = () => {
        ensureSpace(rowHeight + 4);
        const rowY = doc.y;
        let x = left;
        visibleColumns.forEach((column, index) => {
          doc.rect(x, rowY, columnWidths[index], rowHeight).fill(primary);
          doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
          textAt(
            pdfText(column.label, ''),
            x + 5,
            rowY + 7,
            { width: columnWidths[index] - 10, height: 12, ellipsis: true },
          );
          x += columnWidths[index];
        });
        doc.y = rowY + rowHeight;
      };

      drawTableHeader();
      const scores = Array.isArray(report.scores) ? report.scores : [];
      scores.forEach((score, rowIndex) => {
        ensureSpace(rowHeight);
        if (doc.y === 56) drawTableHeader();
        const values = {
          subject: score.subject,
          marks: score.marks,
          maxMarks: score.maxMarks,
          percentage: `${score.percentage}%`,
          grade: score.grade || '—',
          points: score.points,
        };
        const rowY = doc.y;
        let x = left;
        visibleColumns.forEach((column, index) => {
          const fill = rowIndex % 2 === 0 ? '#ffffff' : '#f1f5f9';
          doc.rect(x, rowY, columnWidths[index], rowHeight).fillAndStroke(fill, '#cbd5e1');
          doc.fillColor('#172033').font('Helvetica').fontSize(8);
          textAt(
            pdfText(values[column.key]),
            x + 5,
            rowY + 7,
            { width: columnWidths[index] - 10, height: 12, ellipsis: true },
          );
          x += columnWidths[index];
        });
        doc.y = rowY + rowHeight;
      });
      if (!scores.length) {
        ensureSpace(rowHeight);
        const rowY = doc.y;
        doc.rect(left, rowY, width, rowHeight).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.fillColor('#64748b').font('Helvetica').fontSize(8);
        textAt('No marks have been recorded.', left + 6, rowY + 7);
        doc.y = rowY + rowHeight;
      }
      if (config.showGrandTotal !== false && scores.length) {
        ensureSpace(rowHeight);
        const rowY = doc.y;
        doc.rect(left, rowY, width, rowHeight).fill('#e2e8f0');
        doc.fillColor(primary).font('Helvetica-Bold').fontSize(8);
        textAt(
          `TOTAL  ${report.metrics?.totalMarks || 0} / ${report.metrics?.maxMarks || 0}`,
          left + 6,
          rowY + 7,
        );
        doc.y = rowY + rowHeight;
      }
    };

    const drawAttendance = (title) => {
      const attendance = report.metrics?.attendance || {};
      sectionHeading(title);
      ensureSpace(36);
      const rowY = doc.y;
      doc.roundedRect(left, rowY, width, 30, 4).fillAndStroke('#f8fafc', '#cbd5e1');
      const values = [
        `Recorded days: ${attendance.total || 0}`,
        `Present: ${attendance.present || 0}`,
        `Absent: ${attendance.absent || 0}`,
        `Attendance: ${attendance.rate || 0}%`,
      ];
      const itemWidth = width / values.length;
      values.forEach((value, index) => {
        doc.fillColor(index === 3 ? primary : '#334155').font(index === 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        textAt(pdfText(value), left + index * itemWidth + 6, rowY + 10, {
            width: itemWidth - 12,
            height: 12,
            align: 'center',
            ellipsis: true,
          });
      });
      doc.y = rowY + 38;
    };

    const drawRemarks = (section) => {
      sectionHeading(section.title);
      const remarks = [
        ['Class teacher', config.classTeacherRemark],
        ['Principal', config.principalRemark],
      ];
      remarks.forEach(([label, value]) => {
        ensureSpace(42);
        const rowY = doc.y;
        doc.fillColor(primary).font('Helvetica-Bold').fontSize(8);
        textAt(`${label}:`, left, rowY, { width });
        doc.fillColor('#334155').font('Helvetica').fontSize(9);
        textAt(pdfText(value), left, rowY + 12, {
          width,
          height: 25,
          ellipsis: true,
        });
        doc.y = rowY + 38;
      });
    };

    const drawSignatures = (section) => {
      sectionHeading(section.title);
      ensureSpace(58);
      const labels = [
        config.classTeacherName || 'Class teacher',
        config.examControllerName || 'Exam controller',
        config.principalName || 'Principal',
      ];
      const itemWidth = width / labels.length;
      const rowY = doc.y;
      labels.forEach((label, index) => {
        const x = left + index * itemWidth + 7;
        doc.moveTo(x, rowY + 22).lineTo(x + itemWidth - 14, rowY + 22).lineWidth(0.7).stroke('#475569');
        doc.fillColor('#334155').font('Helvetica').fontSize(7);
        textAt(pdfText(label), x, rowY + 27, {
          width: itemWidth - 14,
          height: 12,
          align: 'center',
          ellipsis: true,
        });
        doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6);
        textAt(
          ['CLASS TEACHER', 'EXAM CONTROLLER', 'PRINCIPAL'][index],
          x,
          rowY + 40,
          { width: itemWidth - 14, align: 'center' },
        );
      });
      doc.y = rowY + 62;
    };

    const drawSection = (section) => {
      if (!section || !section.kind) return;
      if (section.kind === 'scores') return drawScores(section);
      if (section.kind === 'metrics') {
        if (config.showMetrics !== false) return drawMetrics(section);
        return;
      }
      if (section.kind === 'attendance') {
        if (config.showAttendance !== false) return drawAttendance(section.title);
        return;
      }
      if (section.kind === 'remarks') return drawRemarks(section);
      if (section.kind === 'signatures') {
        if (config.showSignatures !== false) return drawSignatures(section);
        return;
      }
      return drawFields(section);
    };

    doc.rect(0, 0, doc.page.width, doc.page.height).fill(paper);
    doc.rect(0, 0, doc.page.width, 9).fill(accent);
    doc.fillColor(primary).font('Helvetica-Bold').fontSize(18);
    textAt(schoolName, left, 24, { width: width - 95 });
    doc.fillColor('#64748b').font('Helvetica').fontSize(8);
    const contact = [config.address || school?.address, config.phone || school?.phone, config.email]
      .filter(Boolean)
      .map((item) => pdfText(item, ''))
      .join('  |  ');
    if (contact) textAt(contact, left, 48, { width });
    if (config.motto) {
      doc.fillColor('#475569').font('Helvetica-Oblique').fontSize(8);
      textAt(pdfText(config.motto, ''), left, 61, { width });
    }
    doc.circle(right - 25, 43, 21).fill(accent);
    doc.fillColor(primary).font('Helvetica-Bold').fontSize(16);
    textAt(pdfText(schoolName.charAt(0), 'S'), right - 35, 33, { width: 20, align: 'center' });
    doc.y = 78;

    const titleY = doc.y;
    doc.rect(left, titleY, width, 49).fill(primary);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15);
    textAt(reportTitle, left + 12, titleY + 8, {
      width: width - 24,
      align: 'center',
      height: 18,
      ellipsis: true,
    });
    doc.font('Helvetica').fontSize(9);
    textAt(`${examTitle}${yearTerm ? `  |  ${pdfText(yearTerm)}` : ''}`, left + 12, titleY + 29, {
      width: width - 24,
      align: 'center',
      height: 12,
      ellipsis: true,
    });
    doc.y = titleY + 62;
    doc.rect(left, doc.y, width, 4).fill(accent);
    doc.y += 10;

    const sections = reportSections.length ? reportSections : [{
      title: 'STUDENT INFORMATION',
      kind: 'fields',
      cells: [{
        fields: [
          { key: 'studentName', label: 'Student name' },
          { key: 'admissionNumber', label: 'Admission number' },
          { key: 'className', label: 'Class' },
          { key: 'streamName', label: 'Stream' },
          { key: 'session', label: 'Session' },
        ],
      }],
    }];
    sections.forEach(drawSection);
    if (config.showAttendance !== false && !sections.some((section) => section.kind === 'attendance')) {
      drawAttendance('ATTENDANCE');
    }
    if (config.showSignatures !== false && !sections.some((section) => section.kind === 'signatures')) {
      drawSignatures({ title: 'APPROVALS' });
    }

    const verificationQr = QRCode.toBuffer(verification.verificationUrl, {
      type: 'png',
      width: 180,
      margin: 1,
      errorCorrectionLevel: 'H',
    });
    verificationQr.then((qrBuffer) => {
      ensureSpace(84);
      const sectionY = doc.y;
      doc.moveTo(left, sectionY).lineTo(right, sectionY).lineWidth(1).stroke(accent);
      doc.image(qrBuffer, left, sectionY + 8, { width: 64, height: 64 });
      doc.fillColor(primary).font('Helvetica-Bold').fontSize(9);
      textAt('OFFICIAL VERIFIED DOCUMENT', left + 76, sectionY + 10, { width: width - 76 });
      doc.fillColor('#334155').font('Helvetica').fontSize(8);
      textAt(`Verification code: ${pdfText(verification.verificationCode, '')}`, left + 76, sectionY + 27, { width: width - 76 });
      doc.fillColor('#64748b').fontSize(7);
      textAt(`Issued: ${formatDate(verification.issuedAt)}  |  Scan QR or visit the school verification page.`, left + 76, sectionY + 42, {
        width: width - 76,
        height: 22,
        ellipsis: true,
      });
      doc.rect(0, doc.page.height - 5, doc.page.width, 5).fill(accent);
      doc.end();
    }).catch(reject);
  });
}

module.exports = { createReportCardPdf: createPdf };
