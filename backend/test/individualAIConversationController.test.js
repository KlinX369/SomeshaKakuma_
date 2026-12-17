const test = require('node:test');
const assert = require('node:assert/strict');
const Conversation = require('../models/IndividualAIConversation');
const Message = require('../models/IndividualAIMessage');
const controller = require('../controllers/individualAIConversationController');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

test('conversation reads are scoped to the authenticated learner', async (t) => {
  const originalFindOne = Conversation.findOne;
  t.after(() => {
    Conversation.findOne = originalFindOne;
  });

  const learnerId = '507f1f77bcf86cd799439011';
  Conversation.findOne = async (filter) => {
    assert.deepEqual(filter, {
      _id: '507f1f77bcf86cd799439012',
      learnerId,
    });
    return null;
  };

  const response = createResponse();
  await controller.get({
    user: { _id: learnerId },
    params: { conversationId: '507f1f77bcf86cd799439012' },
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, 'Conversation not found.');
});

test('conversation deletion does not delete a chat owned by another learner', async (t) => {
  const originalFindOne = Conversation.findOne;
  const originalDeleteMany = Message.deleteMany;
  t.after(() => {
    Conversation.findOne = originalFindOne;
    Message.deleteMany = originalDeleteMany;
  });

  let deletionAttempted = false;
  Conversation.findOne = async (filter) => {
    assert.equal(String(filter.learnerId), '507f1f77bcf86cd799439011');
    return null;
  };
  Message.deleteMany = async () => {
    deletionAttempted = true;
  };
  const response = createResponse();

  await controller.remove({
    user: { _id: '507f1f77bcf86cd799439011' },
    params: { conversationId: '507f1f77bcf86cd799439012' },
  }, response);

  assert.equal(deletionAttempted, false);
  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, 'Conversation not found.');
});

test('conversation reads stay within the requested course scope', async (t) => {
  const originalFindOne = Conversation.findOne;
  t.after(() => {
    Conversation.findOne = originalFindOne;
  });
  Conversation.findOne = async () => ({
    _id: '507f1f77bcf86cd799439012',
    learnerId: '507f1f77bcf86cd799439011',
    courseId: null,
  });

  const response = createResponse();
  await controller.get({
    user: { _id: '507f1f77bcf86cd799439011' },
    params: { conversationId: '507f1f77bcf86cd799439012' },
    query: { courseId: '507f1f77bcf86cd799439013' },
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, 'Conversation not found.');
});
