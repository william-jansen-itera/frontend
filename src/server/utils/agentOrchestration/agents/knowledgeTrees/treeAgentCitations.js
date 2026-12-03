import { getAgentToolResultData } from '@/server/utils/agentOrchestration/agentToolResult';

const sourceKey = ({ treeId, nodeId }) => JSON.stringify([String(treeId), String(nodeId)]);

export function selectKnowledgeTreesCitations(toolInvocations, usedSources) {
  const retrievedByKey = new Map();
  for (const { toolName, output } of toolInvocations) {
    if (!toolName.startsWith('search_tree_')) continue;
    for (const entry of getAgentToolResultData(output)?.results ?? []) {
      const key = sourceKey(entry);
      if (retrievedByKey.has(key)) continue;
      retrievedByKey.set(key, {
        toolName,
        treeId: entry.treeId,
        nodeId: entry.nodeId,
        title: entry.title,
        breadcrumb: entry.breadcrumb,
        nodeIdPath: entry.nodeIdPath,
        visibility: entry.visibility ?? null,
        treeDisplayName: entry.treeDisplayName,
        matchSummary: entry.matchSummary ?? null,
        attachmentFileNames: entry.attachmentFileNames ?? [],
      });
    }
  }
  const selected = new Map();
  const invalidSources = [];
  for (const source of usedSources) {
    const key = sourceKey(source);
    const citation = retrievedByKey.get(key);
    if (citation) selected.set(key, citation);
    else invalidSources.push(source);
  }
  return {
    citations: Array.from(selected.values()),
    retrievedCitations: Array.from(retrievedByKey.values()),
    invalidSources,
  };
}
