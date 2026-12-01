export const reportFieldChoices = [
  ['studentName', 'Student name'],
  ['admissionNumber', 'Admission number'],
  ['className', 'Class'],
  ['streamName', 'Stream'],
  ['gender', 'Gender'],
  ['dateOfBirth', 'Date of birth'],
  ['guardianName', 'Parent / guardian'],
  ['session', 'Academic session'],
  ['totalMarks', 'Total marks'],
  ['maxMarks', 'Maximum marks'],
  ['percentage', 'Percentage'],
  ['overallGrade', 'Overall grade'],
  ['classRank', 'Class rank'],
  ['streamRank', 'Stream rank'],
  ['attendanceRate', 'Attendance rate'],
  ['presentDays', 'Present days'],
  ['absentDays', 'Absent days'],
];

export const reportScoreChoices = [
  ['subject', 'Subject'],
  ['marks', 'Marks'],
  ['maxMarks', 'Maximum marks'],
  ['percentage', 'Percentage'],
  ['grade', 'Grade'],
  ['points', 'Points'],
];

export const createTemplateId = (prefix) => (
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
);

export const createDefaultReportTemplate = () => ({
  id: createTemplateId('report'),
  name: 'Classic Gold Report Card',
  config: {
    schoolName: '',
    address: '',
    phone: '',
    email: '',
    motto: '',
    reportTitle: 'REPORT CARD',
    examTitleOverride: '',
    primaryColor: '#182235',
    accentColor: '#c4a64f',
    paperColor: '#ffffff',
    logoUrl: '',
    showLogo: true,
    showStudentPhoto: true,
    showAttendance: true,
    showMetrics: true,
    showSignatures: true,
    classTeacherName: '',
    examControllerName: '',
    principalName: '',
    classTeacherRemark: '',
    principalRemark: '',
  },
  sections: [
    {
      id: createTemplateId('section'),
      title: 'STUDENT INFORMATION',
      kind: 'fields',
      cells: [
        {
          id: createTemplateId('cell'),
          fields: [
            { key: 'studentName', label: 'Student name' },
            { key: 'admissionNumber', label: 'Admission number' },
            { key: 'gender', label: 'Gender' },
          ],
        },
        {
          id: createTemplateId('cell'),
          fields: [
            { key: 'className', label: 'Class' },
            { key: 'streamName', label: 'Stream' },
            { key: 'session', label: 'Session' },
          ],
        },
      ],
    },
    {
      id: createTemplateId('section'),
      title: 'STATEMENT OF MARKS',
      kind: 'scores',
      cells: [],
      columns: [
        { key: 'subject', label: 'Subject', visible: true },
        { key: 'marks', label: 'Marks', visible: true },
        { key: 'maxMarks', label: 'Max', visible: true },
        { key: 'percentage', label: '%', visible: true },
        { key: 'grade', label: 'Grade', visible: true },
      ],
    },
    {
      id: createTemplateId('section'),
      title: 'PERFORMANCE SUMMARY',
      kind: 'metrics',
      cells: [
        {
          id: createTemplateId('cell'),
          fields: [
            { key: 'totalMarks', label: 'Total marks' },
            { key: 'percentage', label: 'Percentage' },
            { key: 'overallGrade', label: 'Overall grade' },
          ],
        },
        {
          id: createTemplateId('cell'),
          fields: [
            { key: 'classRank', label: 'Class rank' },
            { key: 'streamRank', label: 'Stream rank' },
          ],
        },
      ],
    },
  ],
});

export const idFieldChoices = [
  ['schoolName', 'School name'],
  ['studentName', 'Student name'],
  ['admissionNumber', 'Admission number'],
  ['className', 'Class'],
  ['streamName', 'Stream'],
  ['gender', 'Gender'],
  ['dateOfBirth', 'Date of birth'],
  ['guardianPhone', 'Guardian phone'],
  ['crest', 'School crest'],
  ['photo', 'Student photo'],
  ['barcode', 'Barcode'],
  ['qrCode', 'QR code'],
];

export const createDefaultIdTemplate = () => ({
  id: createTemplateId('idcard'),
  name: 'Student Identity Card',
  config: {
    primaryColor: '#102d59',
    accentColor: '#e8b916',
    backgroundColor: '#ffffff',
    logoUrl: '',
    footerText: 'If found, please return to the school office.',
    validUntil: '',
  },
  fields: [
    { key: 'crest', label: 'School crest', x: 4, y: 7, width: 18 },
    { key: 'schoolName', label: 'School name', x: 25, y: 9, width: 70 },
    { key: 'studentName', label: 'Student name', x: 5, y: 55, width: 62 },
    { key: 'admissionNumber', label: 'Admission number', x: 5, y: 64, width: 62 },
    { key: 'className', label: 'Class', x: 5, y: 74, width: 30 },
    { key: 'streamName', label: 'Stream', x: 38, y: 74, width: 28 },
    { key: 'photo', label: 'Student photo', x: 73, y: 31, width: 22 },
    { key: 'barcode', label: 'Barcode', x: 5, y: 82, width: 48 },
    { key: 'qrCode', label: 'QR code', x: 79, y: 63, width: 15 },
  ],
});
