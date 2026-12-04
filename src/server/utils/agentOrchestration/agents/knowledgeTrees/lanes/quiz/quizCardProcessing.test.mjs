import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const stubs = {
  foundryAgentClient: `
    export const getRequiredFoundryConfig = () => ({ modelDeploymentName: 'grading-model' });
    export const getProjectClient = () => {
      globalThis.__quizCards.projectCalls++;
      return { getOpenAIClient: () => ({ responses: { create: async (request) => {
        const state = globalThis.__quizCards;
        state.gradeCalls.push(request);
        if (state.gradeError) throw state.gradeError;
        if (request.text.format.name !== 'quiz_free_answer_grade') throw new Error('Unexpected model request');
        state.afterGrade?.();
        return { status: 'completed', output_text: JSON.stringify(state.grade) };
      } } }) };
    };
  `,
  agentFamilyExecution: `
    export const runAgentFamilyExecution = async () => {
      globalThis.__quizCards.agentCalls++;
      throw new Error('Unexpected conversational execution');
    };
  `,
  treeAgentCatalog: `
    export const KNOWLEDGE_TREES_FAMILY = 'knowledgeTrees';
    export const getPublishedKnowledgeTreesPromptAgent = async () => {
      globalThis.__quizCards.publishedAgentCalls++;
      throw new Error('Conversational path reached');
    };
    export const buildRuntimeTreeToolContext = async (options) => ({
      includedTrees: globalThis.__quizCards.includedTrees,
      handlerMap: new Map([['quiz', (args) => options.interactionRuntime.quiz(args)]]),
      toolPolicies: new Map(),
    });
    export const buildAllowedToolInstruction = () => '';
    export const buildVisibilityScopeContext = () => ({});
    export const buildVisibilityScopeInstruction = () => '';
  `,
  personalCacheTreeRepository: `
    export const getPersonalCacheContext = async (principal) => {
      if (!principal?.userId) throw new Error('Authentication required');
      return { personalCacheTreeId: principal.app + ':' + principal.userId, updatedBy: {} };
    };
    export const readPersonalCacheNotes = (options) => globalThis.__quizCards.read(options);
    export const mutatePersonalCacheNotes = (options) => globalThis.__quizCards.mutate(options);
    export const deletePersonalCachePath = () => { throw new Error('Unexpected setup cleanup during quiz card processing'); };
  `,
  treeConversationRepository: `
    export const beginTreeTurn = async () => ({ state: globalThis.__quizCards.lane });
    export const updateTreeTurn = async (options, patch) => {
      const state = globalThis.__quizCards;
      if (state.lane.version !== options.version) throw new Error('Conversation version mismatch');
      return state.lane = { ...state.lane, ...patch, version: state.lane.version + 1 };
    };
    export const completeTreeTurn = async (options, response) => ({
      ...response, laneContext: { ...globalThis.__quizCards.lane },
    });
    export const failTreeTurn = async () => {
      globalThis.__quizCards.failedTurns++;
      return { ...globalThis.__quizCards.lane };
    };
  `,
  treeCatalog: `
    export const getAuditMetadata = (principal) => ({ updatedByObjectId: principal.userId });
    export const assertTreeAccess = async () => {
      const state = globalThis.__quizCards;
      state.accessChecks++;
      if (state.accessDenied) throw Object.assign(new Error('Source access denied'), { status: 403 });
    };
    export const getTreeList = async () => { throw new Error('Unexpected tree-list lookup'); };
  `,
  sql: `
    export const getRequiredApplicationIdentifier = () => 'app';
    export const sql = {};
    export const withSqlConnection = async () => { throw new Error('Unexpected SQL query'); };
  `,
  logging: 'export const logStructuredTrace = () => {};',
  interactionLookupRepository: 'export const findLatestActiveInteractionId = async () => { throw new Error("Unexpected collector lookup"); };',
  interactionCleanupRepository: 'export const cleanupInactiveInteractions = async () => { throw new Error("Unexpected collector cleanup"); };',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const name = specifier.split('/').at(-1).replace(/\.js$/, '');
    if ((specifier.startsWith('@/') || ['treeConversationRepository', 'interactionLookupRepository', 'interactionCleanupRepository'].includes(name)) && stubs[name]) {
      return { url: `data:text/javascript,${encodeURIComponent(stubs[name])}`, shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../../../../../../../${specifier.slice(2)}.js`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { invokeKnowledgeTreesAgent } = await import('../../treeAgentService.js');
const { createQuizRepository } = await import('./quizRepository.js');
const { currentQuizQuestion, describeQuiz } = await import('./quizState.js');
const repository = createQuizRepository();
const principal = { userId: 'owner', app: 'app' };
const shownAt = { conversationId: 'card-conversation', turnId: 'initial-card' };
let harness;
function setup() {
  const documents = new Map();
  const key = ({ treeId, pathSegments }) => `${treeId}:${JSON.stringify(pathSegments)}`;
  harness = globalThis.__quizCards = {
    projectCalls: 0, publishedAgentCalls: 0, agentCalls: 0, gradeCalls: [], accessChecks: 0, failedTurns: 0,
    includedTrees: [{ id: '42', name: 'Topics' }],
    grade: { verdict: 'correct', feedback: 'You covered most key ideas but missed the seasonal detail.' },
    lane: {
      conversationId: shownAt.conversationId, version: 1, activeLane: 'quiz',
      stage: 'idle', quizId: null, quizSetupId: null, previewId: null, uploadId: null,
    },
    read: (options) => documents.get(key(options)) ?? null,
    mutate: (options) => {
      const change = options.mutate(documents.get(key(options)) ?? null);
      documents.set(key(options), change.notes);
      if (harness.failAfterResolution && change.result.questions?.some((question) => question.resolution)) {
        harness.failAfterResolution = false;
        throw new Error('Connection lost after grading commit');
      }
      return structuredClone(change.result);
    },
  };
}
async function active(type = 'single_choice', count = 2, language = 'da') {
  const source = {
    treeId: '42', rootIds: ['10'], fingerprint: 'a'.repeat(64), excludedLeaves: [],
    leaves: Array.from({ length: count }, (_, index) => ({
      id: String(11 + index), rootId: '10', title: `Leaf ${index}`,
      path: `Topic > Leaf ${index}`, notes: `Frozen fact ${index}.`, revision: null,
    })),
  };
  const questions = source.leaves.map((leaf, index) => {
    const options = ['single_choice', 'multiple_choice'].includes(type)
      ? ['First', 'Second', 'Third'].map((label, index) => ({ id: `option-${index + 1}`, label })) : [];
    const correctOptionIds = type === 'text' ? [] : type === 'yes_no' ? ['yes']
      : type === 'multiple_choice' ? ['option-1', 'option-2'] : ['option-2'];
    return {
      leafId: leaf.id, type, learningObjective: `Understand fact ${index}`, question: `Question ${index}?`,
      options, correctOptionIds,
      optionExplanations: (type === 'yes_no' ? ['yes', 'no'] : options.map(({ id }) => id))
        .map((optionId) => ({ optionId, explanation: `Saved reason for ${optionId}.` })),
      referenceAnswer: `PRIVATE_REFERENCE_${index}`, gradingCriteria: `PRIVATE_CRITERIA_${index}`,
    };
  });
  let state = await repository.createPrepared(principal, source, language);
  state = await repository.activate(principal, state.id, {
    version: state.version, title: 'Saved quiz', questions, questionCount: count,
    assessments: source.leaves.map((leaf) => ({
      leafId: leaf.id, supportedTypes: [type], questionCount: 1, reason: 'One supported fact.',
    })),
  }, shownAt);
  state = await repository.present(principal, state.id, { ...shownAt, expectedVersion: state.version });
  harness.lane.quizId = state.id;
  return state;
}
function submission(state, action = 'submit', value = 'option-2') {
  return {
    interactionId: state.id, workflow: 'quiz', stepId: currentQuizQuestion(state).id, version: state.version,
    action, submissionId: `card-${state.version}`, values: action === 'submit' ? { answer: value } : {},
  };
}
function invoke(input, extra = {}) {
  return invokeKnowledgeTreesAgent({
    principal, visibility: 'private', language: 'en', includeDebug: true,
    conversationId: shownAt.conversationId, turnId: 'card-action',
    message: 'Browser (automated): Submit', interactionSubmission: input, ...extra,
  });
}
function assertDirect(response, mode) {
  assert.equal(response.agent, null);
  assert.deepEqual(response.toolsUsed, []);
  assert.deepEqual(response.toolInvocations, []);
  assert.deepEqual(response.citations, []);
  assert.equal(response.isPersistenceOffer, false);
  assert.equal(response.isPermissionToBroadenRequest, false);
  assert.equal(response.isWaitingForContinuation, false);
  assert.equal(response.debug.executionMode, 'server-quiz');
  assert.equal(response.debug.quizAssessmentMode, mode);
  assert.deepEqual(response.debug.timings.modelCalls, []);
  assert.equal(response.quiz.version, response.interaction.version);
  assert.deepEqual(response.familyPayload.quiz, response.quiz);
  assert.equal(harness.publishedAgentCalls, 0);
  assert.equal(harness.agentCalls, 0);
}

test('selection card answers score and advance with no model or published-agent calls', async () => {
  for (const [type, answer, outcome] of [
    ['single_choice', 'option-2', 'correct'], ['single_choice', 'option-1', 'incorrect'],
    ['multiple_choice', ['option-1', 'option-2'], 'correct'], ['multiple_choice', ['option-1'], 'incorrect'],
    ['yes_no', 'yes', 'correct'], ['yes_no', 'no', 'incorrect'],
  ]) {
    setup();
    const state = await active(type);
    const response = await invoke(submission(state, 'submit', answer));
    assertDirect(response, 'selection');
    assert.equal(response.responseLanguage, 'en');
    assert.equal(response.answer, 'Continue in the card.');
    assert.equal(response.quiz[outcome], 1);
    assert.equal(response.quiz.remaining, 1);
    assert.notEqual(response.interaction.stepId, currentQuizQuestion(state).id);
    assert.equal(response.interaction.review.items.length, type === 'yes_no' ? 2 : 3);
    assert.equal(harness.projectCalls, 0);
    assert.equal(harness.gradeCalls.length, 0);
    assert.ok(harness.accessChecks >= 2);
  }
});

test('reveal skips without a model and exposes the answer only in the immediate card review', async () => {
  setup();
  const state = await active('text');
  const question = currentQuizQuestion(state);
  const response = await invoke(submission(state, 'reveal'));
  assertDirect(response, 'reveal');
  assert.equal(response.quiz.skipped, 1);
  assert.equal(response.quiz.answered, 0);
  assert.deepEqual(response.interaction.review.details, [question.prompt, question.referenceAnswer]);
  assert.equal(response.interaction.review.footer, 'Svaret er vist; spørgsmålet er sprunget over.');
  assert.ok(!response.answer.includes(question.referenceAnswer));
  assert.ok(!JSON.stringify(describeQuiz(await repository.read(principal, state.id))).includes(question.referenceAnswer));
  assert.equal(harness.projectCalls, 0);
  assert.equal(harness.gradeCalls.length, 0);
});

test('open-text cards use exactly the internal grader and preserve resolved feedback or unscored clarification', async () => {
  for (const verdict of ['correct', 'incorrect', 'clarify']) {
    setup();
    const state = await active('text');
    const answer = '  Exact human wording\nincluding whitespace.  ';
    harness.grade = {
      verdict, feedback: verdict === 'clarify' ? 'Please restate your complete answer.' : 'You missed a relevant supporting idea.',
    };
    const response = await invoke(submission(state, 'submit', answer));
    assertDirect(response, 'free-text-model');
    assert.equal(harness.gradeCalls.length, 1);
    assert.equal(harness.projectCalls, 1);
    const gradingInput = JSON.parse(harness.gradeCalls[0].input[1].content);
    assert.equal(gradingInput.humanAnswer, answer);
    assert.equal(gradingInput.language, 'da');
    const saved = await repository.read(principal, state.id);
    if (verdict === 'clarify') {
      assert.equal(response.quiz.answered, 0);
      assert.equal(response.interaction.stepId, currentQuizQuestion(state).id);
      assert.equal(response.interaction.values.answer, answer);
      assert.match(response.interaction.prompt, /Please restate your complete answer/);
      assert.equal(response.interaction.review, undefined);
      assert.equal(saved.questions[0].resolution, null);
    } else {
      assert.equal(response.quiz[verdict], 1);
      assert.deepEqual(response.interaction.review.details, [currentQuizQuestion(state).prompt, harness.grade.feedback]);
      assert.equal(saved.questions[0].resolution.answer, answer);
      assert.ok(!response.answer.includes(harness.grade.feedback));
    }
    assert.equal(saved.pending, null);
    assert.doesNotMatch(JSON.stringify(response.interaction), /PRIVATE_REFERENCE|PRIVATE_CRITERIA/);
  }
});

test('last-answer and last-reveal cards finish with saved scores without conversational completion', async () => {
  for (const action of ['submit', 'reveal']) {
    setup();
    const state = await active('single_choice', 1);
    const response = await invoke(submission(state, action), { language: 'da' });
    assertDirect(response, action === 'submit' ? 'selection' : 'reveal');
    assert.equal(response.responseLanguage, 'da');
    assert.equal(response.interaction.status, 'completed');
    assert.equal(response.quiz.status, 'completed');
    assert.equal(response.quiz.remaining, 0);
    assert.equal(response.quiz.total, 1);
    assert.equal(response.quiz[action === 'submit' ? 'correct' : 'skipped'], 1);
    assert.match(response.answer, /^Quizzen er afsluttet:/);
    assert.deepEqual(response.interaction.allowedActions, []);
    assert.equal(harness.projectCalls, 0);
  }
});

test('stale, invalid, detached and inaccessible card submissions cannot trigger grading or advance a quiz', async () => {
  for (const scenario of ['stale', 'invalid-option', 'detached', 'access-denied', 'wrong-lane', 'upload', 'preview-upload', 'pending-upload']) {
    setup();
    const state = await active();
    const input = submission(state);
    const extra = {};
    if (scenario === 'stale') input.version--;
    if (scenario === 'invalid-option') input.values.answer = 'invented';
    if (scenario === 'detached') harness.lane.quizId = 'different-quiz';
    if (scenario === 'access-denied') harness.accessDenied = true;
    if (scenario === 'wrong-lane') harness.lane.activeLane = 'knowledge.retrieval';
    if (scenario === 'upload') extra.uploadId = 'upload-1';
    if (scenario === 'preview-upload') extra.previewUploadId = 'upload-1';
    if (scenario === 'pending-upload') extra.pendingUploadId = 'upload-1';
    await assert.rejects(invoke(input, extra));
    const saved = await repository.read(principal, state.id);
    assert.equal(saved.pending, null);
    assert.equal(saved.questions[0].resolution, null);
    assert.equal(harness.gradeCalls.length, 0);
    assert.equal(harness.publishedAgentCalls, 0);
  }
});

test('source access is checked again after internal grading before saving an outcome', async () => {
  setup();
  const state = await active('text');
  harness.afterGrade = () => { harness.accessDenied = true; };
  await assert.rejects(invoke(submission(state, 'submit', 'Captured attempt')), { status: 403 });
  const saved = await repository.read(principal, state.id);
  assert.equal(saved.pending.values.answer, 'Captured attempt');
  assert.equal(saved.questions[0].resolution, null);
  assert.equal(harness.gradeCalls.length, 1);
  assert.equal(harness.publishedAgentCalls, 0);
});

test('a grader failure preserves the captured answer and offers explicit resume without a conversational fallback', async () => {
  setup();
  const state = await active('text');
  harness.gradeError = new Error('Grading model unavailable');
  await assert.rejects(invoke(submission(state, 'submit', 'Exact saved attempt')), (error) => {
    assert.match(error.message, /Grading model unavailable/);
    assert.deepEqual(error.interaction.allowedActions, ['resume']);
    return true;
  });
  const saved = await repository.read(principal, state.id);
  assert.equal(saved.pending.values.answer, 'Exact saved attempt');
  assert.equal(saved.questions[0].resolution, null);
  assert.equal(harness.gradeCalls.length, 1);
  assert.equal(harness.publishedAgentCalls, 0);
  assert.equal(harness.failedTurns, 1);
});

test('a response failure after grading commits recovers the saved result and rejects duplicate scoring', async () => {
  setup();
  const state = await active('text', 1);
  const input = submission(state, 'submit', 'Saved answer');
  harness.failAfterResolution = true;
  await assert.rejects(invoke(input), (error) => {
    assert.match(error.message, /Connection lost after grading commit/);
    assert.equal(error.interaction.status, 'completed');
    assert.deepEqual(error.interaction.review.details, [currentQuizQuestion(state).prompt, harness.grade.feedback]);
    return true;
  });
  assert.equal((await repository.read(principal, state.id)).questions[0].resolution.outcome, 'correct');
  await assert.rejects(invoke(input, { turnId: 'duplicate-attempt' }), { status: 409 });
  assert.equal(harness.gradeCalls.length, 1);
  assert.equal(harness.publishedAgentCalls, 0);
});

test('ordinary chat and scoped textarea interpretation still take the conversational path without capturing an answer', async () => {
  for (const scoped of [false, true]) {
    setup();
    const state = await active();
    const { action, submissionId, values, ...context } = submission(state);
    await assert.rejects(invoke(null, {
      message: 'Maybe the second option?', interactionContext: scoped ? context : null,
    }), /Conversational path reached/);
    const saved = await repository.read(principal, state.id);
    assert.equal(saved.pending, null);
    assert.equal(saved.questions[0].resolution, null);
    assert.equal(harness.gradeCalls.length, 0);
    assert.equal(harness.publishedAgentCalls, 1);
  }
});
