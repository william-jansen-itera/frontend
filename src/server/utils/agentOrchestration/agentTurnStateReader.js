import { serializeDebugValue } from '@/server/utils/agentOrchestration/agentDebug';
import {
  parseStructuredAnswerStateResponse,
} from '@/server/utils/agentOrchestration/agentAnswerState';
import {
  getAgentToolResultData,
  getAgentToolResultMeta,
} from '@/server/utils/agentOrchestration/agentToolResult';

export const KNOWLEDGE_MODE_GROUNDED = 'grounded';
export const KNOWLEDGE_MODE_BROAD = 'broad';

function extractAnswerText(response) {
  if (typeof response?.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
  }

  const textOutput = Array.isArray(response?.output)
    ? response.output.find((item) => item?.type === 'message' && Array.isArray(item.content))
    : null;

  if (!textOutput) {
    return '';
  }

  return textOutput.content
    .filter((item) => item?.type === 'output_text' && typeof item.text === 'string')
    .map((item) => item.text.trim())
    .filter(Boolean)
    .join('\n\n');
}

function parseAnswerEnvelope(rawText) {
  const jsonText = rawText.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]?.trim() ?? rawText;
  if (!jsonText.startsWith('{') || !jsonText.endsWith('}')) {
    return null;
  }

  try {
    const parsed = JSON.parse(jsonText);
    return typeof parsed?.answer === 'string' && parsed.answer.trim()
      ? {
        answer: parsed.answer.trim(),
        responseLanguage: typeof parsed.responseLanguage === 'string' ? parsed.responseLanguage.trim() : null,
        languageReason: typeof parsed.languageReason === 'string' ? parsed.languageReason.trim() : null,
      }
      : null;
  } catch {
    return null;
  }
}

function getToolInvocationResultCount(invocation) {
  const metaResultCount = Number(getAgentToolResultMeta(invocation?.output)?.resultCount);

  if (Number.isFinite(metaResultCount)) {
    return metaResultCount;
  }

  const toolData = getAgentToolResultData(invocation?.output);

  if (Number.isFinite(Number(toolData?.count))) {
    return Number(toolData.count);
  }

  if (Array.isArray(toolData?.priceHistory)) {
    return toolData.priceHistory.length;
  }

  return toolData ? 1 : 0;
}

function buildResponseToolInvocations(toolInvocations) {
  return toolInvocations
    .map((invocation) => ({
      toolName: invocation.toolName,
      arguments: invocation.arguments,
      resultCount: getToolInvocationResultCount(invocation),
    }));
}

export function readAgentTurnState({
  finalResponse,
  finalToolInvocations,
  requireReportedAnswerState = true,
  answerStateOptions = undefined,
  debug = null,
}) {
  const structuredAnswerState = (() => {
    try {
      return parseStructuredAnswerStateResponse(finalResponse, answerStateOptions);
    } catch {
      return null;
    }
  })();
  const rawAnswer = extractAnswerText(finalResponse);
  const answerEnvelope = !structuredAnswerState && !requireReportedAnswerState ? parseAnswerEnvelope(rawAnswer) : null;
  const answer = structuredAnswerState?.answer ?? answerEnvelope?.answer ?? rawAnswer;
  const responseToolInvocations = buildResponseToolInvocations(finalToolInvocations);

  if (!structuredAnswerState && requireReportedAnswerState) {
    throw new Error('The agent did not return a valid answer state.');
  }

  const knowledgeMode = structuredAnswerState?.knowledgeMode ?? null;
  const isPermissionToBroadenRequest = structuredAnswerState?.isPermissionToBroadenRequest === true;
  const isPersistenceOffer = structuredAnswerState?.isPersistenceOffer === true;
  const isWaitingForContinuation = structuredAnswerState?.isWaitingForContinuation === true;
  const answerStateExplanation = String(structuredAnswerState?.explanation ?? '').trim() || null;
  const responseLanguage = structuredAnswerState?.responseLanguage ?? answerEnvelope?.responseLanguage ?? null;
  const languageReason = structuredAnswerState?.languageReason ?? answerEnvelope?.languageReason ?? null;
  const usedBroaderKnowledge = knowledgeMode === KNOWLEDGE_MODE_BROAD;
  const isGrounded = !usedBroaderKnowledge;

  if (debug) {
    debug.turnClassification = serializeDebugValue({
      knowledgeMode,
      isPermissionToBroadenRequest,
      isPersistenceOffer,
      ...(answerStateOptions?.requirePersistenceAction ? { persistenceAction: structuredAnswerState.persistenceAction } : {}),
      ...(answerStateOptions?.requireWaitingForContinuation ? { isWaitingForContinuation } : {}),
      ...(answerStateOptions?.requireUsedSources ? { usedSources: structuredAnswerState.usedSources } : {}),
      explanation: answerStateExplanation,
      responseLanguage,
      languageReason,
      responseToolInvocations,
    });
  }

  return {
    answer,
    responseLanguage,
    knowledgeMode,
    isGrounded,
    usedBroaderKnowledge,
    isPermissionToBroadenRequest,
    isPersistenceOffer,
    isWaitingForContinuation,
    responseToolInvocations,
    ...(answerStateOptions?.requireUsedSources ? { usedSources: structuredAnswerState.usedSources } : {}),
  };
}