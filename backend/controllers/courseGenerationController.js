const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const PlatformCourse = require('../models/PlatformCourse');
const PlatformCourseLesson = require('../models/PlatformCourseLesson');
const PlatformCourseAssignment = require('../models/PlatformCourseAssignment');
const PlatformCourseGenerationDraft = require('../models/PlatformCourseGenerationDraft');
const { createLessonCompletionCheck } = require('../services/platformCourseCompletionChecks');
const {
  COURSE_GENERATION_ROOT,
  isCourseGenerationFilePath,
  storeCourseGenerationFile,
} = require('../services/platformCourseFiles');
const {
  getCapabilities,
  getGenerationConfig,
  requestOutline,
  startAnalysis,
  startContentGeneration,
  sourceReferencesForChapter,
} = require('../services/platformCourseGenerationService');
const { MAX_FILE_SIZE, MAX_SOURCE_FILES } = require('../middleware/courseGenerationUpload');
const { COURSE_GENERATION_MIME_TYPES } = require('../services/courseGenerationFileTypes');

const responseError = (res, error, fallback) => {
  const status = error?.statusCode || 500;
  if (status >= 500) console.error('[COURSE GENERATION REQUEST ERROR]', error);
  return res.status(status).json({
    code: error?.code || 'COURSE_GENERATION_ERROR',
    message: error?.statusCode ? error.message : fallback,
  });
};

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function validateMetadata(value = {}) {
  const title = cleanText(value.title, 200);
  const description = cleanText(value.description, 5000);
  const category = cleanText(value.category, 120);
  const level = cleanText(value.level, 80) || 'Beginner';
  const certificateFee = Number(value.certificateFee);
  if (!title) {
    const error = new Error('Choose a course title before saving the generated curriculum.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isSafeInteger(certificateFee) || certificateFee < 1 || certificateFee > 150000) {
    const error = new Error('Set a certificate fee between KES 1 and KES 150,000.');
    error.statusCode = 400;
    throw error;
  }
  return { title, description, category, level, certificateFee };
}

function validateId(value) {
  return mongoose.isValidObjectId(value);
}

async function findDraft(req) {
  if (!validateId(req.params.draftId)) return null;
  return PlatformCourseGenerationDraft.findOne({
    _id: req.params.draftId,
    createdBy: req.user._id,
  }).select('+sources.filePath +sourcePages');
}

function toAdminView(draft) {
  if (!draft) return null;
  return {
    id: String(draft._id),
    status: draft.status,
    generationChapterId: draft.generationChapterId || '',
    progressMessage: draft.progressMessage,
    errorMessage: draft.errorMessage,
    metadata: draft.metadata,
    suggestedMetadata: draft.suggestedMetadata,
    sources: draft.sources.map((source) => ({
      sourceId: source.sourceId,
      fileName: source.fileName,
      mimeType: source.mimeType,
      fileSize: source.fileSize,
      pageCount: source.pageCount,
    })),
    pages: (draft.sourcePages || []).map((page) => ({
      globalPage: page.globalPage,
      sourceId: page.sourceId,
      sourcePage: page.sourcePage,
      text: page.text,
      readable: page.readable,
      warning: page.warning,
    })),
    chapters: draft.chapters,
    generatedLessons: draft.generatedLessons,
    generatedAssignments: draft.generatedAssignments,
    courseId: draft.courseId ? String(draft.courseId) : '',
    updatedAt: draft.updatedAt,
  };
}

async function deleteFileIfPresent(filePath) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function ensureGenerationAvailable(_req, res, next) {
  try {
    getGenerationConfig();
    return next();
  } catch (error) {
    return responseError(res, error, 'Course generation is unavailable.');
  }
}

exports.getCapabilities = (_req, res) => res.json({
  ...getCapabilities(),
  maxFiles: MAX_SOURCE_FILES,
  maxFileSize: MAX_FILE_SIZE,
  acceptedTypes: COURSE_GENERATION_MIME_TYPES,
});

exports.ensureGenerationAvailable = ensureGenerationAvailable;

exports.listDrafts = async (req, res) => {
  try {
    const drafts = await PlatformCourseGenerationDraft.find({
      createdBy: req.user._id,
    })
      .select('status progressMessage errorMessage metadata sources.fileName sources.mimeType sources.pageCount updatedAt')
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean();
    return res.json({
      drafts: drafts.map((draft) => ({
        id: String(draft._id),
        status: draft.status,
        progressMessage: draft.progressMessage,
        errorMessage: draft.errorMessage,
        title: draft.metadata?.title || 'Untitled course draft',
        sources: draft.sources.map((source) => source.fileName),
        updatedAt: draft.updatedAt,
      })),
    });
  } catch (error) {
    return responseError(res, error, 'Unable to load course generation drafts.');
  }
};

exports.createDraft = async (req, res) => {
  let draftId;
  const storedPaths = [];
  try {
    getGenerationConfig();
    if (!Array.isArray(req.files) || !req.files.length) {
      return res.status(400).json({ message: 'Upload at least one supported course source file.' });
    }
    if (req.files.length > MAX_SOURCE_FILES) {
      return res.status(413).json({ message: `Upload no more than ${MAX_SOURCE_FILES} source files at a time.` });
    }
    const metadata = {
      title: cleanText(req.body?.title, 200),
      description: cleanText(req.body?.description, 5000),
      category: cleanText(req.body?.category, 120),
      level: cleanText(req.body?.level, 80) || 'Beginner',
      certificateFee: Number(req.body?.certificateFee),
    };
    if (!Number.isSafeInteger(metadata.certificateFee) || metadata.certificateFee < 1 || metadata.certificateFee > 150000) {
      return res.status(400).json({ message: 'Set a certificate fee between KES 1 and KES 150,000.' });
    }
    draftId = new mongoose.Types.ObjectId();
    const sources = [];
    for (let index = 0; index < req.files.length; index += 1) {
      const file = req.files[index];
      const stored = await storeCourseGenerationFile(file, draftId, index + 1);
      if (!stored) throw new Error('A source file could not be stored.');
      storedPaths.push(stored.filePath);
      sources.push({
        sourceId: crypto.randomUUID(),
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        fileSize: file.size,
        filePath: stored.filePath,
      });
    }
    const draft = await PlatformCourseGenerationDraft.create({
      _id: draftId,
      createdBy: req.user._id,
      status: 'analyzing',
      progressMessage: 'Preparing source files…',
      metadata,
      sources,
    });
    startAnalysis(draft._id);
    return res.status(202).json({ draftId: String(draft._id), status: draft.status });
  } catch (error) {
    await Promise.all(storedPaths.map((filePath) => deleteFileIfPresent(filePath).catch((cleanupError) => {
      console.error('[COURSE GENERATION FILE CLEANUP ERROR]', cleanupError);
    })));
    if (draftId) {
      await fs.promises.rm(path.join(COURSE_GENERATION_ROOT, String(draftId)), { recursive: true, force: true }).catch((cleanupError) => {
        console.error('[COURSE GENERATION DIRECTORY CLEANUP ERROR]', cleanupError);
      });
    }
    await Promise.all((req.files || []).map((file) => deleteFileIfPresent(file.path).catch((cleanupError) => {
      console.error('[COURSE GENERATION STAGING CLEANUP ERROR]', cleanupError);
    })));
    return responseError(res, error, 'Unable to create the course generation draft.');
  }
};

exports.getDraft = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to load the course generation draft.');
  }
};

exports.getSource = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    const source = draft.sources.find((item) => item.sourceId === req.params.sourceId);
    if (!source || !isCourseGenerationFilePath(source.filePath, draft._id)) {
      return res.status(404).json({ message: 'Course source not found.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    const safeFileName = source.fileName.replace(/[^\w .()-]/g, '_');
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
    res.type(source.mimeType);
    return res.sendFile(source.filePath);
  } catch (error) {
    return responseError(res, error, 'Unable to open the course source.');
  }
};

exports.updateOutline = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (!['outline_ready', 'review_ready'].includes(draft.status) &&
        !(draft.status === 'failed' && draft.chapters.length > 0)) {
      return res.status(409).json({ message: 'The outline can only be edited after source analysis is complete.' });
    }
    if (!Array.isArray(req.body?.chapters) || req.body.chapters.length < 1 || req.body.chapters.length > 30) {
      return res.status(400).json({ message: 'Keep between 1 and 30 chapters in the outline.' });
    }
    const availablePageNumbers = new Set(draft.sourcePages.map((page) => page.globalPage));
    const currentChapters = new Map(draft.chapters.map((chapter) => [chapter.chapterId, chapter]));
    const chapters = req.body.chapters.map((input, index) => {
      const current = currentChapters.get(String(input.chapterId || ''));
      if (input.chapterId && !current && !String(input.chapterId).startsWith('new-')) {
        const error = new Error(`Chapter ${index + 1} is not part of this draft.`);
        error.statusCode = 400;
        throw error;
      }
      const title = cleanText(input.title, 120);
      const pageStart = Number(input.pageStart);
      const pageEnd = Number(input.pageEnd);
      const assignmentCount = Number(input.assignmentCount);
      if (!current || !title || !Number.isSafeInteger(pageStart) || !Number.isSafeInteger(pageEnd) ||
          pageStart < 1 || pageEnd < pageStart || !availablePageNumbers.has(pageStart) ||
          !availablePageNumbers.has(pageEnd) || !Number.isSafeInteger(assignmentCount) ||
          assignmentCount < 0 || assignmentCount > 5 ||
          !['Beginner', 'Intermediate', 'Advanced'].includes(input.difficulty)) {
        const error = new Error(`Chapter ${index + 1} has invalid title, page range, assignment count, or difficulty.`);
        error.statusCode = 400;
        throw error;
      }
      return {
        chapterId: current?.chapterId || crypto.randomUUID(),
        title,
        pageStart,
        pageEnd,
        included: input.included !== false,
        assignmentCount,
        difficulty: input.difficulty,
        orderIndex: index,
      };
    });
    const sortedRanges = chapters.filter((chapter) => chapter.included)
      .slice()
      .sort((left, right) => left.pageStart - right.pageStart);
    for (let index = 1; index < sortedRanges.length; index += 1) {
      if (sortedRanges[index].pageStart <= sortedRanges[index - 1].pageEnd) {
        return res.status(400).json({ message: 'Included chapter page ranges cannot overlap.' });
      }
    }
    draft.chapters = chapters;
    draft.generatedLessons = [];
    draft.generatedAssignments = [];
    draft.generationChapterId = '';
    draft.status = 'outline_ready';
    draft.errorMessage = '';
    draft.progressMessage = 'Outline saved. Ready to generate course content.';
    await draft.save();
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to save the chapter outline.');
  }
};

exports.updateSourcePage = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (!['outline_ready', 'failed'].includes(draft.status)) {
      return res.status(409).json({ message: 'Source text can only be edited before course generation starts.' });
    }
    const page = draft.sourcePages.find((item) => item.globalPage === Number(req.params.globalPage));
    const text = String(req.body?.text || '').trim();
    if (!page) return res.status(404).json({ message: 'Source page not found.' });
    if (!text || text.length > 50000) {
      return res.status(400).json({ message: 'Enter readable source text of 1 to 50,000 characters.' });
    }
    page.text = text;
    page.readable = true;
    page.warning = 'Text entered or corrected by an administrator.';
    draft.status = 'outline_ready';
    draft.errorMessage = '';
    draft.progressMessage = 'Source text updated. Rebuild the outline to use the correction.';
    await draft.save();
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to update source page text.');
  }
};

exports.rebuildOutline = async (req, res) => {
  try {
    getGenerationConfig();
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (!['outline_ready', 'failed'].includes(draft.status)) {
      return res.status(409).json({ message: 'The outline cannot be rebuilt while this draft is processing.' });
    }
    const outline = await requestOutline(getGenerationConfig(), draft.sourcePages);
    draft.chapters = outline.chapters;
    draft.suggestedMetadata = outline.metadata;
    draft.generatedLessons = [];
    draft.generatedAssignments = [];
    draft.generationChapterId = '';
    draft.status = 'outline_ready';
    draft.errorMessage = '';
    draft.progressMessage = 'Updated outline is ready for review.';
    await draft.save();
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to rebuild the chapter outline.');
  }
};

exports.generateContent = async (req, res) => {
  try {
    getGenerationConfig();
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    const requestedChapterId = String(req.body?.chapterId || '');
    if (draft.status !== 'outline_ready' &&
        !(draft.status === 'review_ready' && requestedChapterId) &&
        !(draft.status === 'failed' && draft.chapters.length > 0)) {
      return res.status(409).json({ message: 'Save the reviewed outline before generating course content.' });
    }
    const included = draft.chapters.filter((chapter) => (
      chapter.included && (!requestedChapterId || chapter.chapterId === requestedChapterId)
    ));
    if (!included.length) return res.status(400).json({ message: 'Include at least one chapter before generating content.' });
    const unreadablePage = draft.sourcePages.find((page) => (
      !page.readable && included.some((chapter) => page.globalPage >= chapter.pageStart && page.globalPage <= chapter.pageEnd)
    ));
    if (unreadablePage) {
      return res.status(409).json({
        message: `Page ${unreadablePage.globalPage} is unreadable. Enter its text or exclude its chapter before generating content.`,
      });
    }
    draft.status = 'generating';
    draft.generationChapterId = requestedChapterId;
    if (!requestedChapterId) {
      draft.generatedLessons = [];
      draft.generatedAssignments = [];
    }
    draft.errorMessage = '';
    draft.progressMessage = 'Preparing lesson and assignment drafts…';
    await draft.save();
    startContentGeneration(draft._id, requestedChapterId);
    return res.status(202).json({ status: draft.status });
  } catch (error) {
    return responseError(res, error, 'Unable to start course content generation.');
  }
};

exports.retryAnalysis = async (req, res) => {
  try {
    getGenerationConfig();
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (draft.status !== 'failed') {
      return res.status(409).json({ message: 'Only a failed analysis can be retried.' });
    }
    draft.status = 'analyzing';
    draft.generationChapterId = '';
    draft.errorMessage = '';
    draft.progressMessage = 'Retrying source analysis…';
    await draft.save();
    startAnalysis(draft._id);
    return res.status(202).json({ status: draft.status });
  } catch (error) {
    return responseError(res, error, 'Unable to retry source analysis.');
  }
};

function validateGeneratedItems(draft, input) {
  const allowedChapters = new Map(draft.chapters.filter((chapter) => chapter.included)
    .map((chapter) => [chapter.chapterId, chapter]));
  const sourceLessons = new Map(draft.generatedLessons.map((item) => [item.itemId, item]));
  const sourceAssignments = new Map(draft.generatedAssignments.map((item) => [item.itemId, item]));
  const lessons = Array.isArray(input.generatedLessons) ? input.generatedLessons : draft.generatedLessons;
  const assignments = Array.isArray(input.generatedAssignments) ? input.generatedAssignments : draft.generatedAssignments;
  const seenIds = new Set();
  const checkedLessons = lessons.map((item) => {
    const original = sourceLessons.get(String(item.itemId || ''));
    const chapter = allowedChapters.get(String(item.chapterId || ''));
    const title = cleanText(item.title, 200);
    const description = cleanText(item.description, 2000);
    const textContent = cleanText(item.textContent, 50000);
    const completionQuestion = cleanText(item.completionQuestion, 1000);
    const completionAnswer = String(item.completionAnswer || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!original || !chapter || seenIds.has(original.itemId) || !title || !textContent ||
        !completionQuestion || completionAnswer.length < 8 || completionAnswer.length > 200) {
      const error = new Error('Review each generated lesson: its chapter, title, lesson text, question, and 8-200 character answer are required.');
      error.statusCode = 400;
      throw error;
    }
    seenIds.add(original.itemId);
    return { itemId: original.itemId, chapterId: chapter.chapterId, title, description, textContent, completionQuestion, completionAnswer };
  });
  const checkedAssignments = assignments.map((item) => {
    const original = sourceAssignments.get(String(item.itemId || ''));
    const chapter = allowedChapters.get(String(item.chapterId || ''));
    const title = cleanText(item.title, 200);
    const instructions = cleanText(item.instructions, 10000);
    const gradingCriteria = cleanText(item.gradingCriteria, 5000);
    const answerKey = cleanText(item.answerKey, 10000);
    const maxScore = Number(item.maxScore);
    const passMark = Number(item.passMark);
    if (!original || !chapter || seenIds.has(original.itemId) || !title || !gradingCriteria || !answerKey ||
        !Number.isSafeInteger(maxScore) || maxScore < 1 || maxScore > 100000 ||
        !Number.isSafeInteger(passMark) || passMark < 0 || passMark > maxScore) {
      const error = new Error('Review each generated assignment: title, rubric, answer key, and valid score/pass mark are required.');
      error.statusCode = 400;
      throw error;
    }
    seenIds.add(original.itemId);
    return {
      itemId: original.itemId,
      chapterId: chapter.chapterId,
      title,
      instructions,
      gradingCriteria,
      answerKey,
      maxScore,
      passMark,
      isRequired: item.isRequired !== false,
    };
  });
  if (!checkedLessons.length) {
    const error = new Error('Keep at least one generated lesson before saving the course.');
    error.statusCode = 400;
    throw error;
  }
  return { lessons: checkedLessons, assignments: checkedAssignments };
}

exports.updateGeneratedContent = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (draft.status !== 'review_ready') {
      return res.status(409).json({ message: 'Generated content can only be edited while the draft is ready for review.' });
    }
    const generated = validateGeneratedItems(draft, req.body || {});
    const originalLessons = new Map(draft.generatedLessons.map((item) => [item.itemId, item]));
    const originalAssignments = new Map(draft.generatedAssignments.map((item) => [item.itemId, item]));
    draft.generatedLessons = generated.lessons.map((lesson) => ({
      ...lesson,
      sourceReferences: originalLessons.get(lesson.itemId).sourceReferences,
    }));
    draft.generatedAssignments = generated.assignments.map((assignment) => ({
      ...assignment,
      sourceReferences: originalAssignments.get(assignment.itemId).sourceReferences,
    }));
    await draft.save();
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to save reviewed course content.');
  }
};

async function createCourseForDraft(draft, metadata, userId) {
  let course = await PlatformCourse.findOne({ generationDraftId: draft._id }).select('+generationDraftId');
  if (course) return course;
  try {
    return await PlatformCourse.create({
      ...metadata,
      code: crypto.randomBytes(4).toString('hex').toUpperCase(),
      createdBy: userId,
      generationDraftId: draft._id,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    course = await PlatformCourse.findOne({ generationDraftId: draft._id }).select('+generationDraftId');
    if (!course) throw error;
    return course;
  }
}

exports.commitDraft = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (draft.status === 'committed' && draft.courseId) {
      return res.json({ courseId: String(draft.courseId), status: 'committed' });
    }
    if (!['review_ready', 'committing'].includes(draft.status)) {
      return res.status(409).json({ message: 'Generate and review the course content before saving it.' });
    }
    const metadata = validateMetadata(req.body?.metadata || draft.metadata);
    const generated = validateGeneratedItems(draft, req.body || {});
    draft.status = 'committing';
    draft.errorMessage = '';
    draft.metadata = metadata;
    await draft.save();
    const course = await createCourseForDraft(draft, metadata, req.user._id);
    const chapterOrder = new Map(draft.chapters.filter((chapter) => chapter.included)
      .map((chapter, index) => [chapter.chapterId, index]));

    for (const lesson of generated.lessons) {
      const generationItemId = `${String(draft._id)}:lesson:${lesson.itemId}`;
      const existing = await PlatformCourseLesson.findOne({ generationItemId }).select('+generationItemId');
      if (existing) continue;
      const chapter = draft.chapters.find((item) => item.chapterId === lesson.chapterId);
      await PlatformCourseLesson.create({
        courseId: course._id,
        ...lesson,
        ...createLessonCompletionCheck(lesson.completionQuestion, lesson.completionAnswer),
        kind: 'text',
        textContent: lesson.textContent,
        chapterTitle: chapter.title,
        chapterOrderIndex: chapterOrder.get(chapter.chapterId),
        subtopicTitle: '',
        orderIndex: 0,
        sourceReferences: sourceReferencesForChapter(draft.sourcePages, chapter),
        generationItemId,
        isPublished: true,
      });
    }
    for (const assignment of generated.assignments) {
      const generationItemId = `${String(draft._id)}:assignment:${assignment.itemId}`;
      const existing = await PlatformCourseAssignment.findOne({ generationItemId }).select('+generationItemId');
      if (existing) continue;
      const chapter = draft.chapters.find((item) => item.chapterId === assignment.chapterId);
      await PlatformCourseAssignment.create({
        courseId: course._id,
        ...assignment,
        chapterTitle: chapter.title,
        chapterOrderIndex: chapterOrder.get(chapter.chapterId),
        subtopicTitle: '',
        orderIndex: 1,
        sourceReferences: sourceReferencesForChapter(draft.sourcePages, chapter),
        generationItemId,
        isPublished: true,
      });
    }
    draft.courseId = course._id;
    draft.status = 'committed';
    draft.progressMessage = 'Course saved as a draft. Review and publish it when ready.';
    draft.errorMessage = '';
    draft.sourcePages = [];
    draft.generatedLessons = [];
    draft.generatedAssignments = [];
    await draft.save();
    return res.status(201).json({ courseId: String(course._id), status: 'committed' });
  } catch (error) {
    if (validateId(req.params.draftId)) {
      await PlatformCourseGenerationDraft.updateOne(
        { _id: req.params.draftId, createdBy: req.user._id, status: 'committing' },
        { $set: { errorMessage: 'Saving was interrupted. Retry saving to finish the draft without creating duplicates.' } }
      ).catch((saveError) => console.error('[COURSE GENERATION COMMIT STATE ERROR]', saveError));
    }
    return responseError(res, error, 'Unable to save the generated course draft.');
  }
};

exports.deleteSource = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (['analyzing', 'generating', 'committing'].includes(draft.status)) {
      return res.status(409).json({ message: 'Wait for processing to finish before deleting a source.' });
    }
    const sourceIndex = draft.sources.findIndex((source) => source.sourceId === req.params.sourceId);
    if (sourceIndex < 0) return res.status(404).json({ message: 'Course source not found.' });
    const [source] = draft.sources.splice(sourceIndex, 1);
    if (isCourseGenerationFilePath(source.filePath, draft._id)) await deleteFileIfPresent(source.filePath);
    draft.sourcePages = draft.sourcePages.filter((page) => page.sourceId !== source.sourceId);
    draft.progressMessage = 'Source deleted. Generated text and page references remain in the draft.';
    await draft.save();
    return res.json({ draft: toAdminView(draft) });
  } catch (error) {
    return responseError(res, error, 'Unable to delete the course source.');
  }
};

exports.deleteDraft = async (req, res) => {
  try {
    const draft = await findDraft(req);
    if (!draft) return res.status(404).json({ message: 'Course generation draft not found.' });
    if (['analyzing', 'generating', 'committing', 'committed'].includes(draft.status)) {
      return res.status(409).json({ message: 'A processing or saved course draft cannot be removed here.' });
    }
    for (const source of draft.sources) {
      if (isCourseGenerationFilePath(source.filePath, draft._id)) await deleteFileIfPresent(source.filePath);
    }
    await draft.deleteOne();
    return res.json({ message: 'Course generation draft deleted.' });
  } catch (error) {
    return responseError(res, error, 'Unable to delete the course generation draft.');
  }
};
