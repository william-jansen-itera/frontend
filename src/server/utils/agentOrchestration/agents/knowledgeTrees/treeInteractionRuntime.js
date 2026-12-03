import { interactionError } from '@/shared/interactions';
import { createStructuredInputRuntime, collectStructuredInputToolDefinition } from './tools/collectStructuredInputTool/index.js';
import { createQuizRuntime } from './lanes/quiz/quizRuntime.js';

export function createTreeInteractionRuntime(options) {
  const quizRuntime = createQuizRuntime(options);
  const runtimes = new Map([
    ['quiz', { runtime: quizRuntime, toolName: 'quiz' }],
    ['structured-input', {
      runtime: createStructuredInputRuntime({
        ...options,
        isAllowed: () => !options.uploadId && !options.previewUploadId && !options.pendingUploadId,
        getOwner: (specification) => quizRuntime.collectionOwner(specification),
      }),
      toolName: collectStructuredInputToolDefinition.name,
    }],
  ]);
  let current = null;
  function select(workflow) {
    const selected = runtimes.get(workflow);
    if (!selected || current && current !== selected && !current.runtime.completed) {
      throw interactionError('Use only the owning interaction tool in this turn.', 409);
    }
    current = selected;
    return selected.runtime;
  }
  return {
    get controlsTurn() { return current?.runtime.controlsTurn ?? false; },
    get toolName() { return current?.toolName ?? null; },
    async prepare(input) {
      const reference = input.submission ?? input.context;
      if (reference) await select(reference.workflow).prepare(input);
      else if (quizRuntime.hasBoundQuiz) await select('quiz').prepare(input);
    },
    needsCatalog: (input) => (input.submission ?? input.context)?.workflow === 'quiz' ||
      !(input.submission ?? input.context) && quizRuntime.hasBoundQuiz,
    configure: (context) => quizRuntime.configure(context),
    async processSubmission() {
      if (current?.toolName === 'quiz') return current.runtime.processSubmission();
      if (current?.toolName !== collectStructuredInputToolDefinition.name) return null;
      const processed = await current.runtime.processSubmission();
      if (processed?.resumed) await quizRuntime.onCollectionResult('resume', { data: { interaction: processed.interaction } });
      const localized = processed && await quizRuntime.selectionPresentation(processed.interaction);
      return localized ? { ...processed, ...localized } : processed;
    },
    async collect(args) {
      const output = await select('structured-input').handle(args);
      await quizRuntime.onCollectionResult(args.operation, output);
      return output;
    },
    quiz: (args) => select('quiz').handle(args),
    quizProgress: () => quizRuntime.progress(),
    instruction: () => [
      current?.runtime.instruction(),
      current?.toolName === collectStructuredInputToolDefinition.name ? quizRuntime.selectionInstruction() : '',
    ].filter(Boolean).join('\n'),
    validateAnswer(answerState) {
      if (!current && answerState.interaction) return 'Reference only the actual saved interaction from this turn, or omit interaction. Never invent an interactionId.';
      return current?.runtime.validateAnswer(answerState) ?? null;
    },
    async present(language) {
      const card = await current?.runtime.present(language) ?? null;
      const localized = card && await quizRuntime.selectionPresentation(card, language);
      return localized?.interaction ?? card;
    },
    async recovery() {
      const card = await current?.runtime.recovery() ?? null;
      const localized = card && await quizRuntime.selectionPresentation(card);
      return localized?.interaction ?? card;
    },
  };
}
