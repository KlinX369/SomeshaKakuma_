import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle2, CreditCard, Download, Eye, FileText,
  GripVertical, Image as ImageIcon, Plus, Printer, Save, Scissors, Trash2, Upload, Users,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import ReportCardDocument from './ReportCardDocument';
import StudentIdCardPreview from './StudentIdCardPreview';
import {
  createDefaultIdTemplate,
  createDefaultReportTemplate,
  createTemplateId,
  idFieldChoices,
  reportFieldChoices,
  reportScoreChoices,
} from './reportTemplateDefaults';
import './TemplatesTab.css';
import './reportDesigner.css';

const clone = (value) => JSON.parse(JSON.stringify(value));
const fieldLabel = (key, choices) => choices.find(([choice]) => choice === key)?.[1] || key;
const getErrorMessage = (data, fallback) => data?.message || fallback;
const idThemePresets = [
  { name: 'Navy & gold', primary: '#102d59', accent: '#e8b916' },
  { name: 'Royal blue', primary: '#1455a0', accent: '#f3c64e' },
  { name: 'Gold', primary: '#9a6b05', accent: '#f4d166' },
  { name: 'Forest green', primary: '#076b55', accent: '#e9c943' },
  { name: 'Purple', primary: '#6239a6', accent: '#e8b916' },
];
const defaultIdCodeFields = [
  { key: 'barcode', label: 'Barcode', x: 5, y: 82, width: 48 },
  { key: 'qrCode', label: 'QR code', x: 79, y: 63, width: 15 },
];
const includeIdCodeFields = (template) => {
  const fields = [...(template.fields || [])];
  defaultIdCodeFields.forEach((field) => {
    if (fields.length < 20 && !fields.some((existing) => existing.key === field.key)) {
      fields.push({ ...field });
    }
  });
  return { ...template, fields };
};

export default function TemplatesTab() {
  const [mode, setMode] = useState('report');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [options, setOptions] = useState({ school: null, classes: [], streams: [], exams: [], students: [] });
  const [reportTemplates, setReportTemplates] = useState([]);
  const [activeReportId, setActiveReportId] = useState('');
  const [reportDraft, setReportDraft] = useState(createDefaultReportTemplate);
  const [idTemplates, setIdTemplates] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [idDraft, setIdDraft] = useState(createDefaultIdTemplate);
  const [uploading, setUploading] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [previewClassId, setPreviewClassId] = useState('');
  const [previewStreamId, setPreviewStreamId] = useState('');
  const [previewReports, setPreviewReports] = useState([]);
  const [previewStudentId, setPreviewStudentId] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [idClassFilter, setIdClassFilter] = useState('');
  const [idStreamFilter, setIdStreamFilter] = useState('');
  const [idStudentSearch, setIdStudentSearch] = useState('');
  const [idStudentId, setIdStudentId] = useState('');
  const [generatingIdCards, setGeneratingIdCards] = useState(false);
  const [issuingIdVerification, setIssuingIdVerification] = useState(false);
  const [idVerificationByStudent, setIdVerificationByStudent] = useState({});
  const [generatedIdStudents, setGeneratedIdStudents] = useState([]);
  const [generatedIdScope, setGeneratedIdScope] = useState('');
  const [fieldPickerValues, setFieldPickerValues] = useState({});
  const [columnPickerValue, setColumnPickerValue] = useState('subject');
  const [idFieldPickerValue, setIdFieldPickerValue] = useState('studentName');
  const [fieldDropTarget, setFieldDropTarget] = useState('');
  const [sectionDropTarget, setSectionDropTarget] = useState('');
  const [idFieldDropTarget, setIdFieldDropTarget] = useState('');
  const draggedField = useRef(null);
  const draggedSection = useRef(null);
  const draggedIdField = useRef(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [templateResponse, optionsResponse] = await Promise.all([
          secureFetch('/api/sch-admin/templates/report-card'),
          secureFetch('/api/sch-admin/reports/options'),
        ]);
        const templateData = await templateResponse.json().catch(() => ({}));
        const optionsData = await optionsResponse.json().catch(() => ({}));
        if (!templateResponse.ok) throw new Error(getErrorMessage(templateData, 'Failed to load templates.'));
        if (!optionsResponse.ok) throw new Error(getErrorMessage(optionsData, 'Failed to load school report options.'));
        if (!active) return;

        const savedReports = Array.isArray(templateData.reportCardTemplates) ? templateData.reportCardTemplates : [];
        const savedIds = Array.isArray(templateData.idCardTemplates) ? templateData.idCardTemplates : [];
        const initialReport = savedReports.find(
          (item) => item.id === templateData.activeReportCardTemplateId
        ) || savedReports[0] || createDefaultReportTemplate();
        const initialId = includeIdCodeFields(savedIds.find(
          (item) => item.id === templateData.activeIdCardTemplateId
        ) || savedIds[0] || createDefaultIdTemplate());
        if (!savedReports.length) {
          initialReport.config.logoUrl = templateData.branding?.logoUrl || '';
          initialReport.config.primaryColor = templateData.branding?.bandColour || initialReport.config.primaryColor;
          initialReport.config.accentColor = templateData.branding?.accentColour || initialReport.config.accentColor;
          initialReport.config.showStudentPhoto = templateData.branding?.showStudentPhoto !== false;
          initialReport.config.reportTitle = templateData.header?.documentTitle || initialReport.config.reportTitle;
          initialReport.config.phone = templateData.header?.phone || '';
          initialReport.config.email = templateData.header?.email || '';
          initialReport.config.address = templateData.header?.addressLine || '';
          initialReport.config.motto = templateData.header?.motto || '';
          initialReport.config.classTeacherName = templateData.remarks?.classTeacherName || '';
          initialReport.config.principalName = templateData.remarks?.principalName || '';
          initialReport.config.classTeacherRemark = templateData.remarks?.classTeacherRemark || '';
          initialReport.config.principalRemark = templateData.remarks?.principalRemark || '';
        }
        setOptions({
          school: optionsData.school || null,
          classes: optionsData.classes || [],
          streams: optionsData.streams || [],
          exams: optionsData.exams || [],
          students: optionsData.students || [],
        });
        setReportTemplates(savedReports.length ? savedReports : [initialReport]);
        setActiveReportId(templateData.activeReportCardTemplateId || initialReport.id);
        setReportDraft(clone(initialReport));
        setIdTemplates(savedIds.length ? savedIds : [initialId]);
        setActiveId(templateData.activeIdCardTemplateId || initialId.id);
        setIdDraft(clone(initialId));
        setSelectedExamId(optionsData.exams?.[0]?._id || '');
        setIdStudentId(optionsData.students?.[0]?._id || '');
      } catch (loadError) {
        if (active) setError(loadError.message || 'Failed to load templates.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const loadReportPreview = async () => {
      if (!selectedExamId) {
        setPreviewReports([]);
        setPreviewStudentId('');
        return;
      }
      setPreviewLoading(true);
      const params = new URLSearchParams({ examId: selectedExamId, page: '1', pageSize: '100' });
      if (previewClassId) params.set('classId', previewClassId);
      if (previewStreamId) params.set('streamId', previewStreamId);
      try {
        const response = await secureFetch(`/api/sch-admin/reports/overview?${params.toString()}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(getErrorMessage(data, 'Could not load preview results.'));
        if (!active) return;
        const reports = data.students || [];
        setPreviewReports(reports);
        setPreviewStudentId((current) => (
          reports.some((report) => String(report.student._id) === String(current))
            ? current
            : String(reports[0]?.student?._id || '')
        ));
      } catch (previewError) {
        if (active) setError(previewError.message || 'Could not load preview results.');
      } finally {
        if (active) setPreviewLoading(false);
      }
    };
    loadReportPreview();
    return () => { active = false; };
  }, [selectedExamId, previewClassId, previewStreamId]);

  const reportPreview = previewReports.find(
    (report) => String(report.student._id) === String(previewStudentId)
  ) || previewReports[0];
  const reportExam = options.exams.find((exam) => String(exam._id) === String(selectedExamId));
  const previewStreams = options.streams.filter(
    (stream) => String(stream.classId?._id || stream.classId) === String(previewClassId)
  );
  const idStreams = options.streams.filter(
    (stream) => String(stream.classId?._id || stream.classId) === String(idClassFilter)
  );
  const filteredIdStudents = options.students.filter((student) => {
    const query = idStudentSearch.trim().toLowerCase();
    return (!idClassFilter || String(student.classId) === String(idClassFilter)) &&
      (!idStreamFilter || String(student.streamId) === String(idStreamFilter)) &&
      (!query || `${student.name} ${student.studentId}`.toLowerCase().includes(query));
  });
  const selectedIdStudent = filteredIdStudents.find(
    (student) => String(student._id) === String(idStudentId)
  ) || filteredIdStudents[0];

  const updateReportConfig = (key, value) => {
    setReportDraft((current) => ({ ...current, config: { ...current.config, [key]: value } }));
  };
  const updateIdConfig = (key, value) => {
    setIdDraft((current) => ({ ...current, config: { ...current.config, [key]: value } }));
  };
  const updateSection = (sectionId, update) => {
    setReportDraft((current) => ({
      ...current,
      sections: current.sections.map((section) => (
        section.id === sectionId ? update(section) : section
      )),
    }));
  };
  const updateCell = (sectionId, cellId, update) => updateSection(sectionId, (section) => ({
    ...section,
    cells: section.cells.map((cell) => (cell.id === cellId ? update(cell) : cell)),
  }));
  const addField = (sectionId, cellId) => {
    const pickerKey = `${sectionId}:${cellId}`;
    const key = fieldPickerValues[pickerKey];
    if (!key) return;
    updateCell(sectionId, cellId, (cell) => ({
      ...cell,
      fields: cell.fields.length >= 20
        ? cell.fields
        : [...cell.fields, { key, label: fieldLabel(key, reportFieldChoices) }],
    }));
    setFieldPickerValues((current) => ({ ...current, [pickerKey]: '' }));
  };

  const splitCell = (sectionId, cellId) => updateSection(sectionId, (section) => {
    const cellIndex = section.cells.findIndex((cell) => cell.id === cellId);
    if (cellIndex < 0 || section.cells.length >= 8) return section;
    const cells = [...section.cells];
    const source = cells[cellIndex];
    const splitAt = Math.ceil(source.fields.length / 2);
    cells[cellIndex] = { ...source, fields: source.fields.slice(0, splitAt) };
    cells.splice(cellIndex + 1, 0, {
      id: createTemplateId('cell'),
      fields: source.fields.slice(splitAt),
    });
    return { ...section, cells };
  });

  const moveReportField = (source, toSectionId, toCellId, toIndex) => {
    if (!source) return;
    setReportDraft((current) => {
      const next = clone(current);
      const sourceSection = next.sections.find((section) => section.id === source.sectionId);
      const targetSection = next.sections.find((section) => section.id === toSectionId);
      const sourceCell = sourceSection?.cells.find((cell) => cell.id === source.cellId);
      const targetCell = targetSection?.cells.find((cell) => cell.id === toCellId);
      if (!sourceCell || !targetCell) return current;
      const [field] = sourceCell.fields.splice(source.index, 1);
      if (!field) return current;
      const sameCell = sourceSection.id === toSectionId && source.cellId === toCellId;
      const insertionIndex = toIndex === undefined ? targetCell.fields.length : toIndex;
      const adjustedIndex = sameCell && toIndex !== undefined && source.index < insertionIndex
        ? insertionIndex - 1
        : insertionIndex;
      targetCell.fields.splice(Math.max(0, Math.min(targetCell.fields.length, adjustedIndex)), 0, field);
      return next;
    });
  };

  const dropReportField = (event, toSectionId, toCellId, toIndex) => {
    event.preventDefault();
    event.stopPropagation();
    moveReportField(draggedField.current, toSectionId, toCellId, toIndex);
    draggedField.current = null;
    setFieldDropTarget('');
  };

  const moveReportSection = (fromId, toId) => {
    if (!fromId || fromId === toId) return;
    setReportDraft((current) => {
      const sections = [...current.sections];
      const fromIndex = sections.findIndex((section) => section.id === fromId);
      const toIndex = sections.findIndex((section) => section.id === toId);
      if (fromIndex < 0 || toIndex < 0) return current;
      const [section] = sections.splice(fromIndex, 1);
      sections.splice(fromIndex < toIndex ? toIndex - 1 : toIndex, 0, section);
      return { ...current, sections };
    });
  };

  const dropReportSection = (event, toId) => {
    if (!draggedSection.current) return;
    event.preventDefault();
    event.stopPropagation();
    moveReportSection(draggedSection.current, toId);
    draggedSection.current = null;
    setSectionDropTarget('');
  };

  const moveIdField = (fieldKey, toIndex) => {
    setIdDraft((current) => {
      const fields = [...current.fields];
      const fromIndex = fields.findIndex((field) => field.key === fieldKey);
      if (fromIndex < 0 || toIndex < 0 || toIndex > fields.length || fromIndex === toIndex) return current;
      const [field] = fields.splice(fromIndex, 1);
      const adjustedIndex = fromIndex < toIndex ? toIndex - 1 : toIndex;
      fields.splice(adjustedIndex, 0, field);
      return { ...current, fields };
    });
  };

  const dropIdField = (event, toIndex) => {
    event.preventDefault();
    event.stopPropagation();
    moveIdField(draggedIdField.current, toIndex);
    draggedIdField.current = null;
    setIdFieldDropTarget('');
  };

  const addSection = () => setReportDraft((current) => (
    current.sections.length >= 20 ? current : {
      ...current,
      sections: [...current.sections, {
        id: createTemplateId('section'),
        title: 'NEW SECTION',
        kind: 'fields',
        cells: [{ id: createTemplateId('cell'), fields: [] }],
      }],
    }
  ));

  const addScoreColumn = () => {
    if (reportDraft.sections.some((section) => (
      section.kind === 'scores' && section.columns.some((column) => column.key === columnPickerValue)
    ))) return;
    setReportDraft((current) => ({
      ...current,
      sections: current.sections.map((section) => section.kind === 'scores'
        ? { ...section, columns: [...section.columns, { key: columnPickerValue, label: fieldLabel(columnPickerValue, reportScoreChoices), visible: true }] }
        : section),
    }));
  };

  const updateTemplateCollection = async (type, templates, activeTemplateId) => {
    const response = await secureFetch('/api/sch-admin/templates/report-card', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reportCardTemplates: type === 'report' ? templates : reportTemplates,
        activeReportCardTemplateId: type === 'report' ? activeTemplateId : activeReportId,
        idCardTemplates: type === 'id' ? templates : idTemplates,
        activeIdCardTemplateId: type === 'id' ? activeTemplateId : activeId,
        branding: type === 'report' ? {
          logoUrl: reportDraft.config.logoUrl,
          bandColour: reportDraft.config.primaryColor,
          accentColour: reportDraft.config.accentColor,
          showStudentPhoto: reportDraft.config.showStudentPhoto,
        } : undefined,
        header: type === 'report' ? {
          documentTitle: reportDraft.config.reportTitle,
          phone: reportDraft.config.phone,
          email: reportDraft.config.email,
          addressLine: reportDraft.config.address,
          motto: reportDraft.config.motto,
        } : undefined,
        remarks: type === 'report' ? {
          classTeacherName: reportDraft.config.classTeacherName,
          principalName: reportDraft.config.principalName,
          classTeacherRemark: reportDraft.config.classTeacherRemark,
          principalRemark: reportDraft.config.principalRemark,
        } : undefined,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(getErrorMessage(data, 'Failed to save templates.'));
    const saved = data.template || {};
    setReportTemplates(saved.reportCardTemplates || reportTemplates);
    setIdTemplates(saved.idCardTemplates || idTemplates);
    setActiveReportId(saved.activeReportCardTemplateId || activeReportId);
    setActiveId(saved.activeIdCardTemplateId || activeId);
  };

  const saveTemplate = async (type, asNew = false) => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const isReport = type === 'report';
      if (asNew && (isReport ? reportTemplates.length : idTemplates.length) >= 20) {
        throw new Error('You can save up to 20 templates of each type.');
      }
      const draft = clone(isReport ? reportDraft : idDraft);
      if (asNew) {
        draft.id = createTemplateId(isReport ? 'report' : 'idcard');
        draft.name = `${draft.name || (isReport ? 'Report card' : 'ID card')} copy`.slice(0, 80);
      }
      const source = isReport ? reportTemplates : idTemplates;
      const next = asNew
        ? [...source, draft]
        : source.map((template) => template.id === draft.id ? draft : template);
      if (!source.some((template) => template.id === draft.id) && !asNew) next.push(draft);
      await updateTemplateCollection(type, next, draft.id);
      if (isReport) {
        setReportDraft(draft);
        setActiveReportId(draft.id);
      } else {
        setIdDraft(draft);
        setActiveId(draft.id);
      }
      setSuccess(`${isReport ? 'Report card' : 'ID card'} template saved and set as active.`);
    } catch (saveError) {
      setError(saveError.message || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const deleteTemplate = async (type) => {
    const isReport = type === 'report';
    const templates = isReport ? reportTemplates : idTemplates;
    const draft = isReport ? reportDraft : idDraft;
    if (templates.length <= 1) {
      setError('Keep at least one template for each card type.');
      return;
    }
    if (!window.confirm(`Delete “${draft.name}”?`)) return;
    const remaining = templates.filter((template) => template.id !== draft.id);
    const nextActive = remaining[0].id;
    setSaving(true);
    setError('');
    try {
      await updateTemplateCollection(type, remaining, nextActive);
      if (isReport) {
        setReportDraft(clone(remaining[0]));
        setActiveReportId(nextActive);
      } else {
        setIdDraft(includeIdCodeFields(clone(remaining[0])));
        setActiveId(nextActive);
      }
      setSuccess('Template deleted.');
    } catch (deleteError) {
      setError(deleteError.message || 'Failed to delete template.');
    } finally {
      setSaving(false);
    }
  };

  const loadTemplate = (type, id) => {
    const isReport = type === 'report';
    const template = (isReport ? reportTemplates : idTemplates).find((item) => item.id === id);
    if (!template) return;
    if (isReport) setReportDraft(clone(template));
    else setIdDraft(includeIdCodeFields(clone(template)));
    setError('');
    setSuccess('');
  };

  const uploadAsset = async (event, target, key) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      setError('Choose an image file no larger than 5 MB.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('context', 'REPORT_TEMPLATE');
      formData.append('file', file);
      const response = await secureFetch('/api/upload', { method: 'POST', body: formData });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.url) throw new Error(getErrorMessage(data, 'Image upload failed.'));
      if (target === 'report') updateReportConfig(key, data.url);
      else updateIdConfig(key, data.url);
    } catch (uploadError) {
      setError(uploadError.message || 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const addIdField = () => {
    if (idDraft.fields.some((field) => field.key === idFieldPickerValue) || idDraft.fields.length >= 20) return;
    const [key, label] = idFieldChoices.find(([item]) => item === idFieldPickerValue) || [];
    if (!key) return;
    setIdDraft((current) => ({
      ...current,
      fields: [...current.fields, { key, label, x: 5, y: 45, width: 35 }],
    }));
  };

  const generateAllIdCards = async () => {
    if (!idClassFilter) {
      setError('Choose a class before generating IDs for all students.');
      return;
    }

    setGeneratingIdCards(true);
    setError('');
    setSuccess('');
    setGeneratedIdStudents([]);
    try {
      const params = new URLSearchParams({ classId: idClassFilter });
      if (idStreamFilter) params.set('streamId', idStreamFilter);
      const response = await secureFetch(`/api/sch-admin/reports/id-card/students?${params.toString()}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(getErrorMessage(data, 'Could not load students for ID generation.'));
      if (!Array.isArray(data.students) || !data.students.length) {
        throw new Error('No students were found in the selected class or stream.');
      }

      const issueResponse = await secureFetch('/api/sch-admin/reports/id-card/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds: data.students.map((student) => student._id) }),
      });
      const issuedData = await issueResponse.json().catch(() => ({}));
      if (!issueResponse.ok) throw new Error(getErrorMessage(issuedData, 'Could not issue ID card verification codes.'));
      const verificationMap = Object.fromEntries(
        (issuedData.issued || []).map((item) => [String(item.studentId), item])
      );
      setIdVerificationByStudent((current) => ({ ...current, ...verificationMap }));
      setGeneratedIdStudents(data.students
        .filter((student) => verificationMap[String(student._id)])
        .map((student) => ({ ...student, verification: verificationMap[String(student._id)] })));
      setGeneratedIdScope(`${data.class?.name || 'Selected class'}${data.stream?.name ? ` · ${data.stream.name}` : ' · all streams'}`);
      setSuccess(`${Object.keys(verificationMap).length} of ${data.students.length} student ID cards issued with verification.`);
      if (issuedData.failed?.length) {
        setError(`Verification was not issued for ${issuedData.failed.length} student(s). ${issuedData.failed[0].message}`);
      }
    } catch (generationError) {
      setError(generationError.message || 'Could not generate student ID cards.');
    } finally {
      setGeneratingIdCards(false);
    }
  };

  const printIdCard = async (target = 'single') => {
    if (target === 'single' && selectedIdStudent && !idVerificationByStudent[String(selectedIdStudent._id)]) {
      setIssuingIdVerification(true);
      setError('');
      try {
        const response = await secureFetch('/api/sch-admin/reports/id-card/verifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentIds: [selectedIdStudent._id] }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(getErrorMessage(data, 'Could not issue ID card verification.'));
        const verification = data.issued?.find((item) => String(item.studentId) === String(selectedIdStudent._id));
        if (!verification) throw new Error(data.failed?.[0]?.message || 'Could not issue ID card verification.');
        setIdVerificationByStudent((current) => ({ ...current, [String(verification.studentId)]: verification }));
        await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
      } catch (verificationError) {
        setError(verificationError.message || 'Could not issue ID card verification.');
        setIssuingIdVerification(false);
        return;
      }
      setIssuingIdVerification(false);
    }
    const body = document.body;
    body.classList.add('id-card-print-mode');
    body.classList.toggle('id-card-batch-print', target === 'batch');
    body.classList.toggle('id-card-single-print', target === 'single');
    const cleanup = () => body.classList.remove('id-card-print-mode', 'id-card-batch-print', 'id-card-single-print');
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  };

  if (loading) return <div className="sa-card sa-empty">Loading templates…</div>;

  return (
    <div className="tpl-v2">
      <header className="tpl-v2-header">
        <div>
          <h2>Document studio</h2>
          <p>Design, preview and save reusable report cards and student ID cards.</p>
        </div>
        <div className="tpl-v2-toolbar">
          {mode === 'report' ? (
            <>
              <button className="tpl-v2-button" onClick={() => saveTemplate('report', true)} disabled={saving || reportTemplates.length >= 20}><Plus size={15} /> Save as new</button>
              <button className="tpl-v2-button primary" onClick={() => saveTemplate('report')} disabled={saving}><Save size={15} /> {saving ? 'Saving…' : 'Save & activate'}</button>
            </>
          ) : (
            <>
              <button className="tpl-v2-button" onClick={() => saveTemplate('id', true)} disabled={saving || idTemplates.length >= 20}><Plus size={15} /> Save as new</button>
              <button className="tpl-v2-button primary" onClick={() => saveTemplate('id')} disabled={saving}><Save size={15} /> {saving ? 'Saving…' : 'Save & activate'}</button>
            </>
          )}
        </div>
      </header>

      {error && <div className="tpl-v2-alert"><AlertCircle size={16} />{error}</div>}
      {success && <div className="tpl-v2-alert success"><CheckCircle2 size={16} />{success}</div>}

      <div className="tpl-v2-tabs">
        <button className={mode === 'report' ? 'active' : ''} onClick={() => setMode('report')}><FileText size={16} />Report cards</button>
        <button className={mode === 'id' ? 'active' : ''} onClick={() => setMode('id')}><CreditCard size={16} />Student ID cards</button>
      </div>

      {mode === 'report' ? (
        <div className="tpl-v2-layout">
          <div className="tpl-v2-panel">
            <div className="tpl-v2-toolbar tpl-v2-list">
              <label className="tpl-v2-label">Template
                <select value={reportDraft.id} onChange={(event) => loadTemplate('report', event.target.value)}>
                  {reportTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.id === activeReportId ? ' · Active' : ''}</option>)}
                </select>
              </label>
              <button className="tpl-v2-button danger" title="Delete template" onClick={() => deleteTemplate('report')} disabled={saving || reportTemplates.length < 2}><Trash2 size={15} /></button>
            </div>
            <div className="tpl-v2-form-grid" style={{ marginTop: 14 }}>
              <label className="tpl-v2-label">Template name
                <input className="tpl-v2-input" maxLength={80} value={reportDraft.name} onChange={(event) => setReportDraft((current) => ({ ...current, name: event.target.value }))} />
              </label>
              <label className="tpl-v2-label">Report title
                <input className="tpl-v2-input" maxLength={50} value={reportDraft.config.reportTitle} onChange={(event) => updateReportConfig('reportTitle', event.target.value)} />
              </label>
              <label className="tpl-v2-label">Exam name override (optional)
                <input className="tpl-v2-input" maxLength={100} placeholder={reportExam?.title || 'Use selected exam name'} value={reportDraft.config.examTitleOverride} onChange={(event) => updateReportConfig('examTitleOverride', event.target.value)} />
              </label>
              <label className="tpl-v2-label">School name
                <input className="tpl-v2-input" maxLength={120} value={reportDraft.config.schoolName} placeholder={options.school?.name || 'Use school name'} onChange={(event) => updateReportConfig('schoolName', event.target.value)} />
              </label>
              <label className="tpl-v2-label">Address
                <input className="tpl-v2-input" maxLength={200} value={reportDraft.config.address} placeholder={options.school?.address || ''} onChange={(event) => updateReportConfig('address', event.target.value)} />
              </label>
              <label className="tpl-v2-label">Phone
                <input className="tpl-v2-input" maxLength={30} value={reportDraft.config.phone} placeholder={options.school?.phone || ''} onChange={(event) => updateReportConfig('phone', event.target.value)} />
              </label>
              <label className="tpl-v2-label">Email
                <input className="tpl-v2-input" type="email" maxLength={120} value={reportDraft.config.email} onChange={(event) => updateReportConfig('email', event.target.value)} />
              </label>
              <label className="tpl-v2-label wide">School motto
                <input className="tpl-v2-input" maxLength={120} value={reportDraft.config.motto} onChange={(event) => updateReportConfig('motto', event.target.value)} />
              </label>
              <label className="tpl-v2-label">Primary colour
                <span className="tpl-v2-color"><input type="color" value={reportDraft.config.primaryColor} onChange={(event) => updateReportConfig('primaryColor', event.target.value)} />{reportDraft.config.primaryColor}</span>
              </label>
              <label className="tpl-v2-label">Accent / border colour
                <span className="tpl-v2-color"><input type="color" value={reportDraft.config.accentColor} onChange={(event) => updateReportConfig('accentColor', event.target.value)} />{reportDraft.config.accentColor}</span>
              </label>
              <label className="tpl-v2-label">Paper colour
                <span className="tpl-v2-color"><input type="color" value={reportDraft.config.paperColor} onChange={(event) => updateReportConfig('paperColor', event.target.value)} />{reportDraft.config.paperColor}</span>
              </label>
              <div className="tpl-v2-label wide">School crest / logo
                <div className="tpl-v2-upload">
                  {reportDraft.config.logoUrl && <img src={reportDraft.config.logoUrl} alt="School crest" />}
                  <label className="tpl-v2-button"><Upload size={14} />{uploading ? 'Uploading…' : 'Upload crest'}
                    <input type="file" accept="image/*" hidden disabled={uploading} onChange={(event) => uploadAsset(event, 'report', 'logoUrl')} />
                  </label>
                  <label className="tpl-v2-toggle"><input type="checkbox" checked={reportDraft.config.showLogo} onChange={(event) => updateReportConfig('showLogo', event.target.checked)} />Show logo</label>
                  <label className="tpl-v2-toggle"><input type="checkbox" checked={reportDraft.config.showStudentPhoto} onChange={(event) => updateReportConfig('showStudentPhoto', event.target.checked)} />Student photo</label>
                  <label className="tpl-v2-toggle"><input type="checkbox" checked={reportDraft.config.showAttendance} onChange={(event) => updateReportConfig('showAttendance', event.target.checked)} />Attendance</label>
                  <label className="tpl-v2-toggle"><input type="checkbox" checked={reportDraft.config.showMetrics} onChange={(event) => updateReportConfig('showMetrics', event.target.checked)} />Performance summary</label>
                  <label className="tpl-v2-toggle"><input type="checkbox" checked={reportDraft.config.showSignatures} onChange={(event) => updateReportConfig('showSignatures', event.target.checked)} />Signatures</label>
                </div>
              </div>
            </div>

            <div className="tpl-v2-subhead">
              <h3>Page layout &amp; fields</h3>
              <button className="tpl-v2-button" onClick={addSection} disabled={reportDraft.sections.length >= 20}><Plus size={14} /> Add section</button>
            </div>
            <p className="tpl-v2-help">Drag section handles to reorder the page. Drag fields between cells or directly in the preview; arrow controls are available for precise keyboard and touch placement.</p>

            {reportDraft.sections.map((section, sectionIndex) => (
              <section
                className={`tpl-v2-section ${sectionDropTarget === section.id ? 'drop-target' : ''}`}
                key={section.id}
                onDragOver={(event) => {
                  if (draggedSection.current) {
                    event.preventDefault();
                    setSectionDropTarget(section.id);
                  }
                }}
                onDrop={(event) => dropReportSection(event, section.id)}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setSectionDropTarget('');
                }}
              >
                <div className="tpl-v2-section-head">
                  <button
                    type="button"
                    className="tpl-v2-drag-button"
                    title="Drag to reorder section"
                    aria-label={`Drag ${section.title} section to reorder`}
                    draggable
                    onDragStart={(event) => {
                      draggedSection.current = section.id;
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', section.id);
                    }}
                    onDragEnd={() => {
                      draggedSection.current = null;
                      setSectionDropTarget('');
                    }}
                  >
                    <GripVertical size={17} />
                  </button>
                  <input aria-label="Section title" maxLength={60} value={section.title} onChange={(event) => updateSection(section.id, (current) => ({ ...current, title: event.target.value }))} />
                  <select aria-label="Section type" value={section.kind} onChange={(event) => updateSection(section.id, (current) => ({
                    ...current,
                    kind: event.target.value,
                    columns: event.target.value === 'scores' ? (current.columns || [{ key: 'subject', label: 'Subject', visible: true }, { key: 'marks', label: 'Marks', visible: true }, { key: 'grade', label: 'Grade', visible: true }]) : current.columns,
                  }))}>
                    <option value="fields">Information</option>
                    <option value="metrics">Summary</option>
                    <option value="scores">Scores table</option>
                    <option value="attendance">Attendance</option>
                    <option value="remarks">Remarks</option>
                    <option value="signatures">Signatures</option>
                  </select>
                  <button className="tpl-v2-icon-button" title="Move section up" disabled={!sectionIndex} onClick={() => setReportDraft((current) => {
                    const sections = [...current.sections];
                    [sections[sectionIndex - 1], sections[sectionIndex]] = [sections[sectionIndex], sections[sectionIndex - 1]];
                    return { ...current, sections };
                  })}><ArrowUp size={14} /></button>
                  <button className="tpl-v2-icon-button" title="Move section down" disabled={sectionIndex === reportDraft.sections.length - 1} onClick={() => setReportDraft((current) => {
                    const sections = [...current.sections];
                    [sections[sectionIndex], sections[sectionIndex + 1]] = [sections[sectionIndex + 1], sections[sectionIndex]];
                    return { ...current, sections };
                  })}><ArrowDown size={14} /></button>
                  <button className="tpl-v2-icon-button" title="Remove section" onClick={() => setReportDraft((current) => ({ ...current, sections: current.sections.filter((item) => item.id !== section.id) }))}><Trash2 size={14} /></button>
                </div>

                {section.kind === 'scores' ? (
                  <div className="tpl-v2-score-columns">
                    {(section.columns || []).map((column) => (
                      <div className="tpl-v2-score-column" key={column.key}>
                        <input type="checkbox" aria-label={`Show ${column.key}`} checked={column.visible !== false} onChange={(event) => updateSection(section.id, (current) => ({
                          ...current, columns: current.columns.map((item) => item.key === column.key ? { ...item, visible: event.target.checked } : item),
                        }))} />
                        <input type="text" maxLength={30} aria-label={`${column.key} heading`} value={column.label} onChange={(event) => updateSection(section.id, (current) => ({
                          ...current, columns: current.columns.map((item) => item.key === column.key ? { ...item, label: event.target.value } : item),
                        }))} />
                        <small>{fieldLabel(column.key, reportScoreChoices)}</small>
                        <button className="tpl-v2-icon-button" title="Remove score column" onClick={() => updateSection(section.id, (current) => ({ ...current, columns: current.columns.filter((item) => item.key !== column.key) }))}><Trash2 size={13} /></button>
                      </div>
                    ))}
                    <div className="tpl-v2-field-picker">
                      <select value={columnPickerValue} onChange={(event) => setColumnPickerValue(event.target.value)}>
                        {reportScoreChoices.filter(([key]) => !section.columns?.some((column) => column.key === key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                      <button className="tpl-v2-button" onClick={addScoreColumn} disabled={section.columns?.length >= 8}><Plus size={13} />Add score column</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="tpl-v2-cell-grid">
                      {section.cells.map((cell, cellIndex) => {
                        const pickerKey = `${section.id}:${cell.id}`;
                        return (
                          <div
                            key={cell.id}
                            className={`tpl-v2-cell ${fieldDropTarget === `${section.id}:${cell.id}:append` ? 'drop-target' : ''}`}
                            onDragOver={(event) => {
                              if (draggedField.current) {
                                event.preventDefault();
                                setFieldDropTarget(`${section.id}:${cell.id}:append`);
                              }
                            }}
                            onDrop={(event) => dropReportField(event, section.id, cell.id)}
                          >
                            <div className="tpl-v2-cell-head">
                              <span>Cell {cellIndex + 1}</span>
                              <button className="tpl-v2-icon-button" title="Split this cell" onClick={() => splitCell(section.id, cell.id)} disabled={section.cells.length >= 8}><Scissors size={13} /></button>
                            </div>
                            {cell.fields.map((field, fieldIndex) => (
                              <div
                                className={`tpl-v2-field-chip ${fieldDropTarget === `${section.id}:${cell.id}:${fieldIndex}` ? 'drop-target' : ''}`}
                                key={`${field.key}-${fieldIndex}`}
                                draggable
                                onDragStart={(event) => {
                                  draggedField.current = { sectionId: section.id, cellId: cell.id, index: fieldIndex };
                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData('text/plain', field.key);
                                }}
                                onDragEnd={() => {
                                  draggedField.current = null;
                                  setFieldDropTarget('');
                                }}
                                onDragOver={(event) => {
                                  if (draggedField.current) {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setFieldDropTarget(`${section.id}:${cell.id}:${fieldIndex}`);
                                  }
                                }}
                                onDrop={(event) => dropReportField(event, section.id, cell.id, fieldIndex)}
                              >
                                <GripVertical size={13} color="var(--sa-muted)" />
                                <input aria-label={`${field.key} label`} maxLength={80} value={field.label} onChange={(event) => updateCell(section.id, cell.id, (current) => ({
                                  ...current, fields: current.fields.map((item, index) => index === fieldIndex ? { ...item, label: event.target.value } : item),
                                }))} />
                                <button className="tpl-v2-icon-button" title="Move field up" aria-label="Move field up" disabled={!fieldIndex} onClick={() => moveReportField({ sectionId: section.id, cellId: cell.id, index: fieldIndex }, section.id, cell.id, fieldIndex - 1)}><ArrowUp size={12} /></button>
                                <button className="tpl-v2-icon-button" title="Move field down" aria-label="Move field down" disabled={fieldIndex === cell.fields.length - 1} onClick={() => moveReportField({ sectionId: section.id, cellId: cell.id, index: fieldIndex }, section.id, cell.id, fieldIndex + 2)}><ArrowDown size={12} /></button>
                                <button className="tpl-v2-icon-button" title="Remove field" aria-label="Remove field" onClick={() => updateCell(section.id, cell.id, (current) => ({ ...current, fields: current.fields.filter((_, index) => index !== fieldIndex) }))}><Trash2 size={12} /></button>
                              </div>
                            ))}
                            <div className="tpl-v2-field-picker">
                              <select aria-label="Choose field to add" value={fieldPickerValues[pickerKey] || ''} onChange={(event) => setFieldPickerValues((current) => ({ ...current, [pickerKey]: event.target.value }))}>
                                <option value="">Add field…</option>
                                {reportFieldChoices.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                              </select>
                              <button className="tpl-v2-icon-button" title="Add selected field" onClick={() => addField(section.id, cell.id)} disabled={cell.fields.length >= 20}><Plus size={14} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <button className="tpl-v2-button" style={{ marginTop: 8 }} onClick={() => updateSection(section.id, (current) => current.cells.length >= 8 ? current : ({
                      ...current, cells: [...current.cells, { id: createTemplateId('cell'), fields: [] }],
                    }))} disabled={section.cells.length >= 8}><Plus size={13} />Add cell</button>
                  </>
                )}
              </section>
            ))}

            <div className="tpl-v2-subhead">
              <h3>Remarks &amp; signatories</h3>
            </div>
            <div className="tpl-v2-form-grid">
              <label className="tpl-v2-label">Class teacher name<input className="tpl-v2-input" maxLength={100} value={reportDraft.config.classTeacherName} onChange={(event) => updateReportConfig('classTeacherName', event.target.value)} /></label>
              <label className="tpl-v2-label">Exam controller name<input className="tpl-v2-input" maxLength={100} value={reportDraft.config.examControllerName} onChange={(event) => updateReportConfig('examControllerName', event.target.value)} /></label>
              <label className="tpl-v2-label">Principal name<input className="tpl-v2-input" maxLength={100} value={reportDraft.config.principalName} onChange={(event) => updateReportConfig('principalName', event.target.value)} /></label>
              <label className="tpl-v2-label">Teacher remark<input className="tpl-v2-input" maxLength={250} value={reportDraft.config.classTeacherRemark} onChange={(event) => updateReportConfig('classTeacherRemark', event.target.value)} /></label>
              <label className="tpl-v2-label">Principal remark<input className="tpl-v2-input" maxLength={250} value={reportDraft.config.principalRemark} onChange={(event) => updateReportConfig('principalRemark', event.target.value)} /></label>
            </div>
          </div>

          <div className="tpl-v2-panel tpl-v2-preview-panel">
            <div className="tpl-v2-preview-toolbar">
              <div><h3 style={{ marginBottom: 3 }}>Live report preview</h3><span className="tpl-v2-template-meta">Changes render immediately; save to activate this layout.</span></div>
              <button className="tpl-v2-button" onClick={() => window.print()} disabled={!reportPreview}><Printer size={14} />Print / PDF</button>
            </div>
            <div className="tpl-v2-preview-toolbar">
              <label className="tpl-v2-label">Exam
                <select value={selectedExamId} onChange={(event) => setSelectedExamId(event.target.value)}>
                  {!options.exams.length && <option value="">No exams created</option>}
                  {options.exams.map((exam) => <option key={exam._id} value={exam._id}>{exam.title} · {exam.academicYear} {exam.term}</option>)}
                </select>
              </label>
              <label className="tpl-v2-label">Class
                <select value={previewClassId} onChange={(event) => { setPreviewClassId(event.target.value); setPreviewStreamId(''); }}>
                  <option value="">All available classes</option>
                  {options.classes.map((classItem) => <option key={classItem._id} value={classItem._id}>{classItem.name}</option>)}
                </select>
              </label>
              <label className="tpl-v2-label">Stream
                <select value={previewStreamId} onChange={(event) => setPreviewStreamId(event.target.value)} disabled={!previewStreams.length}>
                  <option value="">All streams</option>
                  {previewStreams.map((stream) => <option key={stream._id} value={stream._id}>{stream.name}</option>)}
                </select>
              </label>
              <label className="tpl-v2-label">Student
                <select value={previewStudentId} onChange={(event) => setPreviewStudentId(event.target.value)} disabled={!previewReports.length}>
                  {previewReports.map((report) => <option key={report.student._id} value={report.student._id}>{report.student.name} · {report.student.studentId}</option>)}
                </select>
              </label>
            </div>
            {previewLoading ? <div className="tpl-v2-empty">Loading live student marks…</div>
              : reportPreview ? (
                <div className="tpl-v2-preview-canvas">
                  <ReportCardDocument
                    template={reportDraft}
                    report={reportPreview}
                    exam={reportExam}
                    school={options.school}
                    onFieldDragStart={(source) => { draggedField.current = source; }}
                    onFieldDragEnd={() => { draggedField.current = null; }}
                    onFieldDrop={(event, target) => dropReportField(
                      event,
                      target.sectionId,
                      target.cellId,
                      target.index
                    )}
                  />
                </div>
              ) : (
                <div className="tpl-v2-empty"><Eye size={28} /><p>Select an exam with recorded results to preview a student's report card.</p></div>
              )}
          </div>
        </div>
      ) : (
        <div className="tpl-v2-layout">
          <div className="tpl-v2-panel">
            <div className="tpl-v2-toolbar tpl-v2-list">
              <label className="tpl-v2-label">Template
                <select value={idDraft.id} onChange={(event) => loadTemplate('id', event.target.value)}>
                  {idTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.id === activeId ? ' · Active' : ''}</option>)}
                </select>
              </label>
              <button className="tpl-v2-button danger" title="Delete template" onClick={() => deleteTemplate('id')} disabled={saving || idTemplates.length < 2}><Trash2 size={15} /></button>
            </div>
            <div className="tpl-v2-form-grid" style={{ marginTop: 14 }}>
              <label className="tpl-v2-label">Template name<input className="tpl-v2-input" maxLength={80} value={idDraft.name} onChange={(event) => setIdDraft((current) => ({ ...current, name: event.target.value }))} /></label>
              <label className="tpl-v2-label">School name (optional)<input className="tpl-v2-input" maxLength={120} value={idDraft.config.schoolName || ''} onChange={(event) => updateIdConfig('schoolName', event.target.value)} placeholder={options.school?.name || ''} /></label>
              <label className="tpl-v2-label">Primary colour<span className="tpl-v2-color"><input type="color" value={idDraft.config.primaryColor} onChange={(event) => updateIdConfig('primaryColor', event.target.value)} />{idDraft.config.primaryColor}</span></label>
              <label className="tpl-v2-label">Accent colour<span className="tpl-v2-color"><input type="color" value={idDraft.config.accentColor} onChange={(event) => updateIdConfig('accentColor', event.target.value)} />{idDraft.config.accentColor}</span></label>
              <label className="tpl-v2-label">Card background<span className="tpl-v2-color"><input type="color" value={idDraft.config.backgroundColor} onChange={(event) => updateIdConfig('backgroundColor', event.target.value)} />{idDraft.config.backgroundColor}</span></label>
              <label className="tpl-v2-label">Valid until<input className="tpl-v2-input" type="date" value={idDraft.config.validUntil || ''} onChange={(event) => updateIdConfig('validUntil', event.target.value)} /></label>
              <label className="tpl-v2-label wide">Footer text<input className="tpl-v2-input" maxLength={100} value={idDraft.config.footerText} onChange={(event) => updateIdConfig('footerText', event.target.value)} /></label>
              <div className="tpl-v2-label wide">School crest
                <div className="tpl-v2-upload">
                  {(idDraft.config.logoUrl || options.school?.logo) && <img src={idDraft.config.logoUrl || options.school.logo} alt="School crest" />}
                  <label className="tpl-v2-button"><Upload size={14} />{uploading ? 'Uploading…' : 'Upload crest'}
                    <input type="file" accept="image/*" hidden disabled={uploading} onChange={(event) => uploadAsset(event, 'id', 'logoUrl')} />
                  </label>
                </div>
              </div>
            </div>
            <div className="tpl-v2-theme-picker" aria-label="ID card theme presets">
              <span>Quick themes</span>
              {idThemePresets.map((theme) => (
                <button
                  type="button"
                  key={theme.name}
                  title={theme.name}
                  aria-label={`Use ${theme.name} theme`}
                  style={{ '--swatch-primary': theme.primary, '--swatch-accent': theme.accent }}
                  onClick={() => setIdDraft((current) => ({
                    ...current,
                    config: { ...current.config, primaryColor: theme.primary, accentColor: theme.accent },
                  }))}
                />
              ))}
            </div>

            <div className="tpl-v2-subhead"><h3>Student data fields</h3><ImageIcon size={16} color="var(--sa-muted)" /></div>
            <p className="tpl-v2-help">Fields size to their content automatically. Drag to reorder, or use the arrows; the card grows vertically when you add more information.</p>
            <div className="tpl-v2-field-picker">
              <select value={idFieldPickerValue} onChange={(event) => setIdFieldPickerValue(event.target.value)}>
                {idFieldChoices.filter(([key]) => !idDraft.fields.some((field) => field.key === key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <button className="tpl-v2-button" onClick={addIdField} disabled={idDraft.fields.length >= 20}><Plus size={13} />Add field</button>
            </div>
            <div className="tpl-v2-id-fields" style={{ marginTop: 10 }}>
              {idDraft.fields.map((field, fieldIndex) => (
                <div
                  className={`tpl-v2-id-field ${idFieldDropTarget === field.key ? 'drop-target' : ''}`}
                  key={field.key}
                  onDragOver={(event) => {
                    if (draggedIdField.current) {
                      event.preventDefault();
                      setIdFieldDropTarget(field.key);
                    }
                  }}
                  onDrop={(event) => dropIdField(event, fieldIndex)}
                >
                  <button
                    type="button"
                    className="tpl-v2-drag-button"
                    title="Drag to reorder field"
                    aria-label={`Drag ${field.label} to reorder`}
                    draggable
                    onDragStart={(event) => {
                      draggedIdField.current = field.key;
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', field.key);
                    }}
                    onDragEnd={() => {
                      draggedIdField.current = null;
                      setIdFieldDropTarget('');
                    }}
                  >
                    <GripVertical size={16} />
                  </button>
                  <input
                    aria-label={`${field.key} label`}
                    maxLength={60}
                    value={field.label}
                    onChange={(event) => setIdDraft((current) => ({
                      ...current,
                      fields: current.fields.map((item) => item.key === field.key
                        ? { ...item, label: event.target.value }
                        : item),
                    }))}
                  />
                  <div className="tpl-v2-id-field-actions">
                    <button className="tpl-v2-icon-button" title="Move field up" aria-label="Move field up" disabled={!fieldIndex} onClick={() => moveIdField(field.key, fieldIndex - 1)}><ArrowUp size={13} /></button>
                    <button className="tpl-v2-icon-button" title="Move field down" aria-label="Move field down" disabled={fieldIndex === idDraft.fields.length - 1} onClick={() => moveIdField(field.key, fieldIndex + 2)}><ArrowDown size={13} /></button>
                    <button className="tpl-v2-icon-button" title="Remove ID field" aria-label="Remove ID field" onClick={() => setIdDraft((current) => ({ ...current, fields: current.fields.filter((item) => item.key !== field.key) }))}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>

            <div className="tpl-v2-subhead"><h3>Generate all IDs</h3><Users size={16} color="var(--sa-muted)" /></div>
            <p className="tpl-v2-help">Choose a class and optionally a stream. Every matching student record is loaded directly from the school database; generation does not save student data.</p>
            <div className="tpl-v2-student-selectors">
              <select value={idClassFilter} onChange={(event) => {
                setIdClassFilter(event.target.value);
                setIdStreamFilter('');
                setGeneratedIdStudents([]);
              }} aria-label="Choose class for ID generation">
                <option value="">Select class</option>
                {options.classes.map((classItem) => <option key={classItem._id} value={classItem._id}>{classItem.name}</option>)}
              </select>
              <select value={idStreamFilter} onChange={(event) => {
                setIdStreamFilter(event.target.value);
                setGeneratedIdStudents([]);
              }} disabled={!idStreams.length} aria-label="Choose stream for ID generation">
                <option value="">All streams</option>
                {idStreams.map((stream) => <option key={stream._id} value={stream._id}>{stream.name}</option>)}
              </select>
              <button className="tpl-v2-button primary" onClick={generateAllIdCards} disabled={generatingIdCards || !idClassFilter}>
                <Users size={14} />{generatingIdCards ? 'Generating…' : 'Generate all'}
              </button>
            </div>

            <div className="tpl-v2-subhead"><h3>Choose student for preview</h3></div>
            <div className="tpl-v2-student-selectors">
              <input value={idStudentSearch} onChange={(event) => setIdStudentSearch(event.target.value)} placeholder="Search name / admission no." aria-label="Search students" />
              <select className="wide" style={{ gridColumn: '1 / -1' }} value={selectedIdStudent?._id || ''} onChange={(event) => setIdStudentId(event.target.value)} aria-label="Select student">
                {!filteredIdStudents.length && <option value="">No students found</option>}
                {filteredIdStudents.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.studentId}</option>)}
              </select>
            </div>
          </div>

          <div className="tpl-v2-panel tpl-v2-preview-panel">
            <div className="tpl-v2-preview-toolbar">
              <div><h3 style={{ marginBottom: 3 }}>Live ID card preview</h3><span className="tpl-v2-template-meta">Automatic layout · card height grows with its fields.</span></div>
              <button className="tpl-v2-button primary" onClick={() => printIdCard('single')} disabled={!selectedIdStudent || issuingIdVerification}>
                <Printer size={14} />{issuingIdVerification ? 'Preparing verification…' : 'Print selected'}
              </button>
            </div>
            <div className="tpl-v2-id-preview">
              {selectedIdStudent ? (
                <StudentIdCardPreview
                  template={idDraft}
                  student={selectedIdStudent}
                  school={options.school}
                  verification={idVerificationByStudent[String(selectedIdStudent._id)]}
                />
              ) : <div className="tpl-v2-empty">Select a student to generate an ID card.</div>}
            </div>
            {selectedIdStudent && (
              <p className="tpl-v2-help">
                Previewing {selectedIdStudent.name} · {selectedIdStudent.studentId || 'No admission number'}.
                Use Print / PDF to print the card or choose “Save as PDF” in the print dialog.
              </p>
            )}
            {generatedIdStudents.length > 0 && (
              <>
                <div className="tpl-v2-id-batch-toolbar">
                  <div>
                    <strong>{generatedIdStudents.length} IDs ready</strong>
                    <span>{generatedIdScope}</span>
                  </div>
                  <button className="tpl-v2-button primary" onClick={() => printIdCard('batch')}>
                    <Download size={14} />Print / download all
                  </button>
                </div>
                <div className="tpl-v2-id-batch" aria-label="Generated student ID cards">
                  {generatedIdStudents.map((student) => (
                    <StudentIdCardPreview
                      key={student._id}
                      template={idDraft}
                      student={student}
                      school={options.school}
                      verification={student.verification}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
