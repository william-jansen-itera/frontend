import { appendDebugStep } from '@/server/utils/agentOrchestration/agentDebug';
import { assertInteractionId } from '../../../shared/interactions.js';

const KNOWLEDGE_MODE_GROUNDED = 'grounded';
const KNOWLEDGE_MODE_BROAD = 'broad';

const STRUCTURED_ANSWER_STATE_RESPONSE_NAME = 'knowledge_trees_final_answer';

function normalizeKnowledgeMode(value) {
  const normalizedValue = String(value ?? '').trim().toLowerCase();

  if (normalizedValue === KNOWLEDGE_MODE_GROUNDED || normalizedValue === KNOWLEDGE_MODE_BROAD) {
    return normalizedValue;
  }

  return null;
}

function extractJsonObjectText(rawText) {
  const normalizedText = String(rawText ?? '').trim();

  if (!normalizedText) {
    return '';
  }

  const fencedMatch = normalizedText.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);

  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const firstBraceIndex = normalizedText.indexOf('{');
  const lastBraceIndex = normalizedText.lastIndexOf('}');

  if (firstBraceIndex >= 0 && lastBraceIndex > firstBraceIndex) {
    return normalizedText.slice(firstBraceIndex, lastBraceIndex + 1).trim();
  }

  return normalizedText;
}

function buildAnswerStateValidationError(message, retryInstruction) {
  return new Error(`${message} ${retryInstruction}`.trim());
}

function buildStructuredResponseRetryInstruction({ allowBroadMode, allowPersistence, requirePersistenceOfferForBroad, requirePersistenceAction = false, requireWaitingForContinuation = false, requireUsedSources = false }) {
  const validStates = !allowBroadMode
    ? [
      `- grounded answer: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=false, isPersistenceOffer=false`,
    ]
    : requirePersistenceOfferForBroad
      ? [
        `- grounded answer: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=false, isPersistenceOffer=false`,
        `- grounded permission request: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=true, isPersistenceOffer=false`,
        `- broad answer: knowledgeMode="${KNOWLEDGE_MODE_BROAD}", isPermissionToBroadenRequest=false, isPersistenceOffer=true`,
      ]
      : !allowPersistence
        ? [
          `- grounded answer: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=false, isPersistenceOffer=false`,
          `- grounded permission request: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=true, isPersistenceOffer=false`,
          `- broad answer: knowledgeMode="${KNOWLEDGE_MODE_BROAD}", isPermissionToBroadenRequest=false, isPersistenceOffer=false`,
        ]
        : [
          `- grounded answer: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=false, isPersistenceOffer=false`,
          `- grounded permission request: knowledgeMode="${KNOWLEDGE_MODE_GROUNDED}", isPermissionToBroadenRequest=true, isPersistenceOffer=false`,
          `- broad answer: knowledgeMode="${KNOWLEDGE_MODE_BROAD}", isPermissionToBroadenRequest=false, isPersistenceOffer=true or false`,
        ];

  return [
    `Return a JSON object with exactly these fields: answer, knowledgeMode, isPermissionToBroadenRequest, isPersistenceOffer, explanation, responseLanguage, languageReason${requirePersistenceAction ? ', persistenceAction' : ''}${requireWaitingForContinuation ? ', isWaitingForContinuation' : ''}${requireUsedSources ? ', usedSources' : ''}.`,
    'Use a non-empty string for answer and explanation.',
    ...(requirePersistenceAction ? ['Set persistenceAction to none, previewed, revised, or saved to match the successful persistence tool used in this turn.'] : []),
    ...(requireWaitingForContinuation ? ['Set isWaitingForContinuation to true only when this reply should show the waiting UI until another turn starts; otherwise set it to false.'] : []),
    ...(requireUsedSources ? ['Set usedSources to an array of exact {treeId,nodeId} string pairs from this turn\'s search_tree_* results that actually support your answer. Use [] when none were used. Never include a source merely because it was retrieved.'] : []),
    ...validStates,
  ].join(' ');
}

function broadConfirmationAllowed({ allowBroadMode, requirePersistenceOfferForBroad }) {
  return allowBroadMode && requirePersistenceOfferForBroad;
}

export function buildStructuredAnswerStateResponseFormat({
  allowBroadMode = true,
  allowPersistence = true,
  requirePersistenceOfferForBroad = false,
  requirePersistenceAction = false,
  requireWaitingForContinuation = false,
  allowInteractions = false,
  requireUsedSources = false,
} = {}) {
  const stateDescription = !allowBroadMode
    ? 'Only grounded answers are valid for this family.'
    : requirePersistenceOfferForBroad
      ? 'Grounded answers stay grounded, permission requests stay grounded with isPermissionToBroadenRequest=true, and completed broad answers must set isPersistenceOffer=true.'
      : !allowPersistence
        ? 'Grounded answers stay grounded, permission requests stay grounded with isPermissionToBroadenRequest=true, and broad answers must keep isPersistenceOffer=false.'
        : 'Return the final answer state using one of the allowed grounded or broad combinations for this family.';

  return {
    verbosity: 'medium',
    format: {
      type: 'json_schema',
      name: STRUCTURED_ANSWER_STATE_RESPONSE_NAME,
      strict: true,
      schema: {
        type: 'object',
        properties: {
          ...(requireUsedSources ? {
            usedSources: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  treeId: { type: 'string', minLength: 1 },
                  nodeId: { type: 'string', minLength: 1 },
                },
                required: ['treeId', 'nodeId'], additionalProperties: false,
              },
              description: 'Shortlist only exact treeId/nodeId pairs from this turn\'s search_tree_* results whose evidence actually supports the final answer, in desired display order. Do not include merely related or unused results. Return [] when no retrieved sources were used, including quiz and other tool-status replies. Never invent IDs or reuse sources only present in conversation history.',
            },
          } : {}),
          ...(allowInteractions ? {
            interaction: {
              type: ['object', 'null'],
              properties: { interactionId: { type: 'string' } },
              required: ['interactionId'], additionalProperties: false,
              description: 'Reference a saved tool-owned interaction by its actual ID, or null. Never supply invented controls.',
            },
          } : {}),
          answer: {
            type: 'string',
            description: 'The final user-facing answer text.',
          },
          knowledgeMode: {
            type: 'string',
            enum: [KNOWLEDGE_MODE_GROUNDED, KNOWLEDGE_MODE_BROAD],
            description: 'Whether the final answer is grounded in tool-derived results or is a broader answer.',
          },
          isPermissionToBroadenRequest: {
            type: 'boolean',
            description: 'True only when the assistant is asking the user for permission to broaden while still staying grounded.',
          },
          isPersistenceOffer: {
            type: 'boolean',
            description: 'True only when the final answer is a completed broad answer whose user-facing text explicitly asks whether to save it in the tree.',
          },
          explanation: {
            type: 'string',
            description: `Brief internal rationale for the selected answer state. ${stateDescription}`,
          },
          responseLanguage: {
            type: 'string',
            description: 'The language you chose for your own reply prose; report the language chosen, not the language of cited evidence.',
          },
          languageReason: {
            type: 'string',
            description: 'Briefly explain whether an explicit request, the latest user message (including a browser-generated completion), or the app-language fallback determined the reply language. Ignore quoted or uploaded evidence as a language signal.',
          },
          ...(requirePersistenceAction ? {
            persistenceAction: {
              type: 'string',
              enum: ['none', 'previewed', 'revised', 'saved'],
              description: 'The latest successful persistence action in this turn, or none if no persistence tool succeeded.',
            },
          } : {}),
          ...(requireWaitingForContinuation ? {
            isWaitingForContinuation: {
              type: 'boolean',
              description: 'Whether this reply should show the waiting UI until the next turn starts.',
            },
          } : {}),
        },
        required: ['answer', 'knowledgeMode', 'isPermissionToBroadenRequest', 'isPersistenceOffer', 'explanation', 'responseLanguage', 'languageReason', ...(requirePersistenceAction ? ['persistenceAction'] : []), ...(requireWaitingForContinuation ? ['isWaitingForContinuation'] : []), ...(allowInteractions ? ['interaction'] : []), ...(requireUsedSources ? ['usedSources'] : [])],
        additionalProperties: false,
      },
    },
  };
}

export function validateReportedAnswerState(
  state,
  {
    allowBroadMode = true,
    allowPersistence = true,
    requirePersistenceOfferForBroad = false,
    requirePersistenceAction = false,
    requireWaitingForContinuation = false,
    requireUsedSources = false,
  } = {},
) {
  const knowledgeMode = normalizeKnowledgeMode(state?.knowledgeMode);
  const isPermissionToBroadenRequest = state?.isPermissionToBroadenRequest === true;
  const isPersistenceOffer = state?.isPersistenceOffer === true;
  const explanation = String(state?.explanation ?? '').trim() || null;
  const allowsBroadConfirmation = broadConfirmationAllowed({
    allowBroadMode,
    requirePersistenceOfferForBroad,
    requirePersistenceAction,
    requireWaitingForContinuation,
  });
  const retryInstruction = buildStructuredResponseRetryInstruction({
    allowBroadMode,
    allowPersistence,
    requirePersistenceOfferForBroad,
    requirePersistenceAction,
    requireWaitingForContinuation,
    requireUsedSources,
  });

  if (!knowledgeMode) {
    throw buildAnswerStateValidationError(
      `Invalid answer state: knowledgeMode must be "${KNOWLEDGE_MODE_GROUNDED}" or "${KNOWLEDGE_MODE_BROAD}".`,
      retryInstruction,
    );
  }

  if (!allowBroadMode && knowledgeMode === KNOWLEDGE_MODE_BROAD) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: this family does not support broad answers.',
      retryInstruction,
    );
  }

  if (isPermissionToBroadenRequest && knowledgeMode !== KNOWLEDGE_MODE_GROUNDED) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: a broad-confirmation request must stay in grounded mode.',
      retryInstruction,
    );
  }

  if (!allowsBroadConfirmation && isPermissionToBroadenRequest) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: this family does not use broad-confirmation turns.',
      retryInstruction,
    );
  }

  if (isPermissionToBroadenRequest && isPersistenceOffer) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: a broad-confirmation request cannot offer persistence.',
      retryInstruction,
    );
  }

  if (isPersistenceOffer && knowledgeMode !== KNOWLEDGE_MODE_BROAD) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: persistence can only be offered from a completed broad answer.',
      retryInstruction,
    );
  }

  if (!allowPersistence && isPersistenceOffer) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: this family does not allow persistence offers.',
      retryInstruction,
    );
  }

  if (requirePersistenceOfferForBroad && knowledgeMode === KNOWLEDGE_MODE_BROAD && !isPersistenceOffer) {
    throw buildAnswerStateValidationError(
      'Invalid answer state: completed broad answers in this family must offer persistence.',
      retryInstruction,
    );
  }

  if (requirePersistenceAction && !['none', 'previewed', 'revised', 'saved'].includes(state?.persistenceAction)) {
    throw buildAnswerStateValidationError('Invalid persistenceAction: report none, previewed, revised, or saved.', retryInstruction);
  }

  if (requireWaitingForContinuation && typeof state?.isWaitingForContinuation !== 'boolean') {
    throw buildAnswerStateValidationError('Invalid isWaitingForContinuation: report true or false.', retryInstruction);
  }
  if (requireUsedSources && (!Array.isArray(state?.usedSources) || state.usedSources.some((source) =>
    !source || typeof source !== 'object' || Array.isArray(source) ||
    Object.keys(source).length !== 2 ||
    typeof source.treeId !== 'string' || !source.treeId.trim() ||
    typeof source.nodeId !== 'string' || !source.nodeId.trim()))) {
    throw buildAnswerStateValidationError('Invalid usedSources: report an array of {treeId,nodeId} string pairs, or [] when no retrieved sources were used.', retryInstruction);
  }

  return {
    knowledgeMode,
    isPermissionToBroadenRequest,
    isPersistenceOffer,
    explanation,
    ...(requirePersistenceAction ? { persistenceAction: state.persistenceAction } : {}),
    ...(requireWaitingForContinuation ? { isWaitingForContinuation: state.isWaitingForContinuation } : {}),
    ...(requireUsedSources ? { usedSources: state.usedSources } : {}),
  };
}

export function parseStructuredAnswerStateResponse(
  response,
  {
    allowBroadMode = true,
    allowPersistence = true,
    requirePersistenceOfferForBroad = false,
    requirePersistenceAction = false,
    requireWaitingForContinuation = false,
    requireUsedSources = false,
  } = {},
) {
  const rawText = String(response?.output_text ?? '').trim();

  if (!rawText) {
    throw new Error('The model returned an empty final response.');
  }

  let parsedResponse;
  const jsonText = extractJsonObjectText(rawText);

  try {
    parsedResponse = JSON.parse(jsonText);
  } catch (error) {
    throw new Error('The final response was not valid JSON.', { cause: error });
  }

  const answer = String(parsedResponse?.answer ?? '').trim();
  if (parsedResponse?.interaction != null) {
    if (typeof parsedResponse.interaction !== 'object' || Array.isArray(parsedResponse.interaction) ||
        Object.keys(parsedResponse.interaction).some((key) => key !== 'interactionId')) {
      throw new Error('The interaction must reference a saved interactionId, not declare controls.');
    }
    assertInteractionId(parsedResponse.interaction.interactionId);
  }

  if (!answer) {
    throw new Error('The final response did not include a non-empty answer.');
  }

  const validatedState = validateReportedAnswerState(parsedResponse, {
    allowBroadMode,
    allowPersistence,
    requirePersistenceOfferForBroad,
    requirePersistenceAction,
    requireWaitingForContinuation,
    requireUsedSources,
  });

  return {
    answer,
    ...validatedState,
    ...(parsedResponse.interaction == null ? {} : { interaction: parsedResponse.interaction }),
    responseLanguage: typeof parsedResponse.responseLanguage === 'string' ? parsedResponse.responseLanguage.trim() : null,
    languageReason: typeof parsedResponse.languageReason === 'string' ? parsedResponse.languageReason.trim() : null,
  };
}

export function buildStructuredAnswerStateFinalResponseValidator({
  allowBroadMode = true,
  allowPersistence = true,
  requirePersistenceOfferForBroad = false,
  requirePersistenceAction = false,
  requireWaitingForContinuation = false,
  requireUsedSources = false,
} = {}) {
  const retryInstruction = buildStructuredResponseRetryInstruction({
    allowBroadMode,
    allowPersistence,
    requirePersistenceOfferForBroad,
    requirePersistenceAction,
    requireWaitingForContinuation,
    requireUsedSources,
  });

  return async ({ response, debug }) => {
    try {
      parseStructuredAnswerStateResponse({
        ...response,
      }, {
        allowBroadMode,
        allowPersistence,
        requirePersistenceOfferForBroad,
        requirePersistenceAction,
        requireWaitingForContinuation,
        requireUsedSources,
      });
      return null;
    } catch (error) {
      if (error?.cause instanceof SyntaxError) {
        appendDebugStep(debug, 'final response JSON parse failed', {
          responseId: response?.id ?? null,
          parseError: error.cause.message,
        });
      }
      const errorMessage = error instanceof Error ? error.message : 'The final response was invalid.';

      return `${errorMessage} Retry by returning valid JSON only. ${retryInstruction}`;
    }
  };
}