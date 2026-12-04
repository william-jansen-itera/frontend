import {
  AGENT_PREVIEW_FEATURES,
  deleteProjectPromptAgent,
  getProjectClient,
  getRequiredFoundryFamilyConfig,
  isNotFoundError,
} from '@/server/utils/foundryAgentClient';
import { buildEmailAgentInstructions } from './instructions/index.js';
import {
  DRAFT_EMAIL_TOOL,
  buildDraftEmailHandler,
  draftEmailToolDefinition,
} from '@/server/utils/agentOrchestration/agents/email/tools/draftEmailTool';
import {
  buildDeleteEmailHandler,
  deleteEmailToolDefinition,
  DELETE_EMAIL_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/deleteEmailTool';
import {
  buildFlagEmailHandler,
  flagEmailToolDefinition,
  FLAG_EMAIL_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/flagEmailTool';
import {
  buildShowEmailHandler,
  showEmailToolDefinition,
  SHOW_EMAIL_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/showEmailTool';
import {
  buildRetrieveEmailsHandler,
  retrieveEmailsToolDefinition,
  RETRIEVE_EMAILS_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/retrieveEmailsTool';
import {
  ANALYZE_EMAIL_TOOL,
  analyzeEmailToolDefinition,
  buildAnalyzeEmailHandler,
} from '@/server/utils/agentOrchestration/agents/email/tools/analyzeEmailTool';
import {
  buildSendEmailHandler,
  sendEmailToolDefinition,
  SEND_EMAIL_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/sendEmailTool';
import {
  buildUnsubscribeEmailHandler,
  unsubscribeEmailToolDefinition,
  UNSUBSCRIBE_EMAIL_TOOL,
} from '@/server/utils/agentOrchestration/agents/email/tools/unsubscribeEmailTool';
export const EMAIL_FAMILY = 'email';

export { buildEmailAgentInstructions };

function buildEmailToolDefinitions() {
  return [
    retrieveEmailsToolDefinition,
    showEmailToolDefinition,
    analyzeEmailToolDefinition,
    deleteEmailToolDefinition,
    flagEmailToolDefinition,
    draftEmailToolDefinition,
    sendEmailToolDefinition,
    unsubscribeEmailToolDefinition,
  ];
}

export function listDefinedEmailTools() {
  return buildEmailToolDefinitions().map((toolDefinition) => ({
    name: String(toolDefinition?.name ?? '').trim() || null,
    description: String(toolDefinition?.description ?? '').trim() || null,
    sourceType: 'static',
    sourceLabel: 'Built-in',
    includedInPromptAgent: true,
  }));
}

function buildEmailPromptAgentDefinition() {
  const { modelDeploymentName, reasoning } = getRequiredFoundryFamilyConfig(EMAIL_FAMILY);

  return {
    kind: 'prompt',
    model: modelDeploymentName,
    ...(reasoning ? { reasoning } : {}),
    instructions: buildEmailAgentInstructions(),
    tools: buildEmailToolDefinitions(),
  };
}

function normalizePromptAgentName(agent, fallbackAgentName = null) {
  return String(agent?.name ?? agent?.id ?? fallbackAgentName ?? '').trim() || null;
}

function normalizePromptAgentTimestamp(agent) {
  return agent?.updatedAt
    ?? agent?.updated_at
    ?? agent?.updatedOn
    ?? agent?.updated_on
    ?? agent?.lastModifiedAt
    ?? agent?.last_modified_at
    ?? agent?.lastModified
    ?? agent?.last_modified
    ?? agent?.createdAt
    ?? agent?.created_at
    ?? agent?.createdOn
    ?? agent?.created_on
    ?? agent?.versions?.latest?.updatedAt
    ?? agent?.versions?.latest?.updated_at
    ?? agent?.versions?.latest?.updatedOn
    ?? agent?.versions?.latest?.updated_on
    ?? agent?.versions?.latest?.lastModifiedAt
    ?? agent?.versions?.latest?.last_modified_at
    ?? agent?.versions?.latest?.lastModified
    ?? agent?.versions?.latest?.last_modified
    ?? agent?.versions?.latest?.createdAt
    ?? agent?.versions?.latest?.created_at
    ?? agent?.versions?.latest?.createdOn
    ?? agent?.versions?.latest?.created_on
    ?? null;
}

export async function getPublishedEmailPromptAgent() {
  const project = getProjectClient();
  const { agentName } = getRequiredFoundryFamilyConfig(EMAIL_FAMILY);

  try {
    return await project.agents.get(agentName, {
      foundryFeatures: AGENT_PREVIEW_FEATURES,
    });
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }

    throw new Error(
      `Foundry agent "${agentName}" was not found. Publish the email family before calling /api/chat.`,
    );
  }
}

export async function getEmailPromptAgentPublishStatus() {
  const { agentName } = getRequiredFoundryFamilyConfig(EMAIL_FAMILY);

  try {
    const agent = await getPublishedEmailPromptAgent();

    return {
      promptAgentStatus: 'published',
      promptAgentName: normalizePromptAgentName(agent, agentName),
      lastPublishedAt: normalizePromptAgentTimestamp(agent),
      toolCount: buildEmailToolDefinitions().length,
      excludedTreeCount: 0,
      agent,
    };
  } catch (error) {
    if (isNotFoundError(error) || String(error?.message ?? '').includes('was not found')) {
      return {
        promptAgentStatus: 'not_published',
        promptAgentName: agentName,
        lastPublishedAt: null,
        toolCount: buildEmailToolDefinitions().length,
        excludedTreeCount: 0,
        agent: null,
      };
    }

    throw error;
  }
}

export async function publishEmailPromptAgent() {
  const project = getProjectClient();
  const { agentName } = getRequiredFoundryFamilyConfig(EMAIL_FAMILY);
  const definition = buildEmailPromptAgentDefinition();
  let agent;

  try {
    agent = await project.agents.update(agentName, definition, {
      foundryFeatures: AGENT_PREVIEW_FEATURES,
    });
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }

    agent = await project.agents.create(agentName, definition, {
      foundryFeatures: AGENT_PREVIEW_FEATURES,
    });
  }

  return {
    promptAgentStatus: 'published',
    promptAgentName: normalizePromptAgentName(agent, agentName),
    lastPublishedAt: normalizePromptAgentTimestamp(agent),
    toolCount: buildEmailToolDefinitions().length,
    excludedTreeCount: 0,
    agent,
  };
}

export async function unpublishEmailPromptAgent() {
  const { agentName } = getRequiredFoundryFamilyConfig(EMAIL_FAMILY);

  try {
    await deleteProjectPromptAgent(agentName);
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }
  }

  return {
    promptAgentStatus: 'not_published',
    promptAgentName: agentName,
    lastPublishedAt: null,
    toolCount: buildEmailToolDefinitions().length,
    excludedTreeCount: 0,
    agent: null,
  };
}

function buildEmailHandlerMap({ includeDebug = false, updatedBy = null, personalCacheTreeId = null } = {}) {
  const handlerMap = new Map();

  handlerMap.set(RETRIEVE_EMAILS_TOOL, buildRetrieveEmailsHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(SHOW_EMAIL_TOOL, buildShowEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(ANALYZE_EMAIL_TOOL, buildAnalyzeEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(FLAG_EMAIL_TOOL, buildFlagEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(DELETE_EMAIL_TOOL, buildDeleteEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(DRAFT_EMAIL_TOOL, buildDraftEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));
  handlerMap.set(SEND_EMAIL_TOOL, buildSendEmailHandler({ includeDebug, personalCacheTreeId }));
  handlerMap.set(UNSUBSCRIBE_EMAIL_TOOL, buildUnsubscribeEmailHandler({ includeDebug, updatedBy, personalCacheTreeId }));

  return handlerMap;
}

export function buildEmailRuntimeContext(options = {}) {
  return {
    tools: buildEmailToolDefinitions(),
    toolPolicies: new Map([
      [RETRIEVE_EMAILS_TOOL, { requiresUserApproval: false }],
      [SHOW_EMAIL_TOOL, { requiresUserApproval: false }],
      [ANALYZE_EMAIL_TOOL, { requiresUserApproval: false }],
      [FLAG_EMAIL_TOOL, { requiresUserApproval: false }],
      [DELETE_EMAIL_TOOL, { requiresUserApproval: true }],
      [DRAFT_EMAIL_TOOL, { requiresUserApproval: false }],
      [SEND_EMAIL_TOOL, { requiresUserApproval: false }],
      [UNSUBSCRIBE_EMAIL_TOOL, { requiresUserApproval: false }],
    ]),
    handlerMap: buildEmailHandlerMap({
      includeDebug: Boolean(options.includeDebug),
      updatedBy: options.updatedBy ?? null,
      personalCacheTreeId: options.personalCacheTreeId ?? null,
    }),
  };
}