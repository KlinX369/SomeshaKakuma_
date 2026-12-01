const ReportTemplate = require('../models/ReportTemplate');

const reportScoreKeys = new Set(['subject', 'marks', 'maxMarks', 'percentage', 'grade', 'points']);
const reportSectionKinds = new Set(['fields', 'metrics', 'scores', 'attendance', 'remarks', 'signatures']);
const reportFieldKeyPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/;
const templateIdPattern = /^[a-zA-Z0-9_-]{1,80}$/;

const getSchoolId = (req) => {
  if (!req.user.schoolId) {
    const err = new Error('No school assigned to this admin.');
    err.statusCode = 403;
    throw err;
  }
  return req.user.schoolId;
};

const validateTemplateCollection = (templates, type) => {
  if (!Array.isArray(templates) || templates.length < 1 || templates.length > 20) {
    const error = new Error('Keep between 1 and 20 saved templates.');
    error.statusCode = 400;
    throw error;
  }

  const ids = new Set();
  templates.forEach((template) => {
    if (
      !template ||
      typeof template !== 'object' ||
      !templateIdPattern.test(String(template.id || '')) ||
      !String(template.name || '').trim() ||
      String(template.name).length > 80
    ) {
      const error = new Error('Each template needs a valid ID and a name of at most 80 characters.');
      error.statusCode = 400;
      throw error;
    }
    if (ids.has(template.id)) {
      const error = new Error('Template IDs must be unique.');
      error.statusCode = 400;
      throw error;
    }
    ids.add(template.id);

    if (JSON.stringify(template).length > 120000) {
      const error = new Error('A template is too large to save.');
      error.statusCode = 400;
      throw error;
    }

    const colorValues = type === 'reportCard'
      ? [template.config?.primaryColor, template.config?.accentColor, template.config?.paperColor]
      : [template.config?.primaryColor, template.config?.accentColor, template.config?.backgroundColor];
    if (colorValues.some((value) => value !== undefined && !/^#[0-9a-fA-F]{6}$/.test(String(value)))) {
      const error = new Error('Template colors must be six-digit hexadecimal values.');
      error.statusCode = 400;
      throw error;
    }

    if (type === 'reportCard') {
      if (!Array.isArray(template.sections) || template.sections.length > 20) {
        const error = new Error('Report card templates must contain no more than 20 sections.');
        error.statusCode = 400;
        throw error;
      }

      template.sections.forEach((section) => {
        if (!section || typeof section !== 'object' ||
            !reportSectionKinds.has(section.kind) ||
            String(section.title || '').length > 80 ||
            !Array.isArray(section.cells) || section.cells.length > 8) {
          const error = new Error('Each report section must contain no more than 8 cells.');
          error.statusCode = 400;
          throw error;
        }
        section.cells.forEach((cell) => {
          if (!cell || typeof cell !== 'object' ||
              !Array.isArray(cell.fields) || cell.fields.length > 20 ||
              cell.fields.some((field) => (
                !field ||
                typeof field !== 'object' ||
                !reportFieldKeyPattern.test(String(field.key || '')) ||
                String(field.label || '').length > 80
              ))) {
            const error = new Error('Report card cells contain an invalid field or too many fields.');
            error.statusCode = 400;
            throw error;
          }
        });
        if (section.kind === 'scores' &&
            (!Array.isArray(section.columns) || section.columns.length > 8 ||
             section.columns.some((column) => !column || !reportScoreKeys.has(column.key)))) {
          const error = new Error('The score table contains an unsupported column.');
          error.statusCode = 400;
          throw error;
        }
      });
    } else {
      if (!Array.isArray(template.fields) || template.fields.length > 20 ||
          template.fields.some((field) => (
            !field ||
            typeof field !== 'object' ||
            !reportFieldKeyPattern.test(String(field.key || '')) ||
            !Number.isFinite(Number(field.x)) ||
            !Number.isFinite(Number(field.y)) ||
            Number(field.x) < 0 || Number(field.x) > 100 ||
            Number(field.y) < 0 || Number(field.y) > 100 ||
            (field.width !== undefined &&
              (!Number.isFinite(Number(field.width)) || Number(field.width) < 5 || Number(field.width) > 100 ||
                Number(field.x) + Number(field.width) > 100))
          ))) {
        const error = new Error('ID card templates contain invalid fields or positions.');
        error.statusCode = 400;
        throw error;
      }
    }
  });
  return templates;
};

exports.getTemplate = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    let template = await ReportTemplate.findOne({ schoolId });
    
    if (!template) {
      template = new ReportTemplate({ schoolId });
      await template.save();
    }
    
    res.status(200).json(template.toObject());
  } catch (error) {
    console.error('[GET TEMPLATE ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to load template.' });
  }
};

exports.saveTemplate = async (req, res) => {
  try {
    const schoolId = getSchoolId(req);
    const {
      branding,
      header,
      remarks,
      reportCardTemplates,
      activeReportCardTemplateId,
      idCardTemplates,
      activeIdCardTemplateId,
    } = req.body;
    
    let template = await ReportTemplate.findOne({ schoolId });
    if (!template) {
      template = new ReportTemplate({ schoolId });
    }

    if (branding) template.branding = { ...template.branding, ...branding };
    if (header) template.header = { ...template.header, ...header };
    if (remarks) template.remarks = { ...template.remarks, ...remarks };
    if (reportCardTemplates !== undefined) {
      template.reportCardTemplates = validateTemplateCollection(reportCardTemplates, 'reportCard');
      template.markModified('reportCardTemplates');
    }
    if (idCardTemplates !== undefined) {
      template.idCardTemplates = validateTemplateCollection(idCardTemplates, 'idCard');
      template.markModified('idCardTemplates');
    }

    if (activeReportCardTemplateId !== undefined) {
      const activeId = String(activeReportCardTemplateId || '');
      if (activeId && !template.reportCardTemplates.some((item) => item.id === activeId)) {
        return res.status(400).json({ message: 'The active report card template does not exist.' });
      }
      template.activeReportCardTemplateId = activeId;
    }
    if (activeIdCardTemplateId !== undefined) {
      const activeId = String(activeIdCardTemplateId || '');
      if (activeId && !template.idCardTemplates.some((item) => item.id === activeId)) {
        return res.status(400).json({ message: 'The active ID card template does not exist.' });
      }
      template.activeIdCardTemplateId = activeId;
    }

    await template.save();
    res.status(200).json({ message: 'Template saved successfully.', template: template.toObject() });
  } catch (error) {
    console.error('[SAVE TEMPLATE ERROR]', error);
    res.status(error.statusCode || 500).json({ message: error.message || 'Failed to save template.' });
  }
};