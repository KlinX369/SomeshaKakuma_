const assert = require('node:assert/strict');
const test = require('node:test');
const PlatformCourseGenerationDraft = require('../models/PlatformCourseGenerationDraft');
const controller = require('../controllers/courseGenerationController');

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('review edits are saved to the owned generation draft with source references intact', async (t) => {
  const originalFindOne = PlatformCourseGenerationDraft.findOne;
  const sourceReferences = [{ sourceId: 'source-1', globalPage: 2, sourcePage: 2 }];
  let saved = false;
  const draft = {
    _id: '507f1f77bcf86cd799439011',
    createdBy: '507f191e810c19729de860ea',
    status: 'review_ready',
    metadata: { title: 'Course', certificateFee: 100 },
    sources: [],
    sourcePages: [],
    chapters: [{ chapterId: 'chapter-1', title: 'Chapter 1', included: true }],
    generatedLessons: [{
      itemId: 'lesson-1',
      chapterId: 'chapter-1',
      title: 'Original lesson',
      description: '',
      textContent: 'Original notes',
      completionQuestion: 'Question?',
      completionAnswer: 'Expected response',
      sourceReferences,
    }],
    generatedAssignments: [{
      itemId: 'assignment-1',
      chapterId: 'chapter-1',
      title: 'Original assignment',
      instructions: 'Complete this task.',
      gradingCriteria: 'Clear rubric',
      answerKey: 'Private answer',
      maxScore: 100,
      passMark: 50,
      sourceReferences,
    }],
    save: async () => { saved = true; },
  };
  let query;
  PlatformCourseGenerationDraft.findOne = (value) => {
    query = value;
    return { select: async () => draft };
  };
  t.after(() => { PlatformCourseGenerationDraft.findOne = originalFindOne; });

  const res = response();
  await controller.updateGeneratedContent({
    params: { draftId: draft._id },
    user: { _id: draft.createdBy },
    body: {
      generatedLessons: [{
        itemId: 'lesson-1',
        chapterId: 'chapter-1',
        title: 'Edited lesson',
        description: '',
        textContent: 'Edited teaching notes',
        completionQuestion: 'Question?',
        completionAnswer: 'Edited expected answer',
      }],
      generatedAssignments: [{
        itemId: 'assignment-1',
        chapterId: 'chapter-1',
        title: 'Edited assignment',
        instructions: 'Updated task instructions.',
        gradingCriteria: 'Updated rubric',
        answerKey: 'Updated private answer',
        maxScore: 100,
        passMark: 50,
      }],
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(query, { _id: draft._id, createdBy: draft.createdBy });
  assert.equal(saved, true);
  assert.equal(draft.generatedLessons[0].title, 'Edited lesson');
  assert.equal(draft.generatedLessons[0].sourceReferences[0].sourceId, 'source-1');
  assert.equal(draft.generatedAssignments[0].answerKey, 'Updated private answer');
  assert.equal(res.body.draft.generatedAssignments[0].answerKey, 'Updated private answer');
});
