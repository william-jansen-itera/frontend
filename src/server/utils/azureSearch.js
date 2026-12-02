const searchEndpoint = process.env.AZURE_SEARCH_ENDPOINT;
const searchIndexName = process.env.AZURE_SEARCH_INDEX_NAME;
const searchChunkIndexName = process.env.AZURE_SEARCH_CHUNK_INDEX_NAME;
const searchQueryKey = process.env.AZURE_SEARCH_QUERY_KEY || process.env.AZURE_SEARCH_ADMIN_KEY;
const searchAdminKey = process.env.AZURE_SEARCH_ADMIN_KEY;
const searchSqlIndexerName = process.env.AZURE_SEARCH_SQL_INDEXER_NAME || 'tree-sql-indexer';
const searchBlobIndexerName = process.env.AZURE_SEARCH_BLOB_INDEXER_NAME || 'tree-blob-indexer';
const applicationIdentifier = process.env.APPLICATION_IDENTIFIER;
const SEARCH_API_VERSION = '2024-07-01';
const DEFAULT_SEARCH_PAGE_TOP = 25;
const DEFAULT_TOOL_TOP = 5;
const MAX_TOP = 25;
const SEARCH_CANDIDATE_TOP = 50;
const VECTOR_RANK_WEIGHT = 2;
const NODE_SCORING_PROFILE = 'node-content-priority';
const NODE_SEARCH_FIELDS = ['content', 'title', 'breadcrumb'];
const ATTACHMENT_SEARCH_FIELDS = ['content', 'ocrText', 'imageDescriptionFiltered', 'attachmentFileName'];
const HIGHLIGHT_PRE_TAG = '[[H]]';
const HIGHLIGHT_POST_TAG = '[[/H]]';
const SEARCH_SELECT_FIELDS = [
  'id',
  'sourceType',
  'appIdentifier',
  'appDisplayName',
  'treeId',
  'treeKey',
  'treeDisplayName',
  'nodeId',
  'parentNodeId',
  'title',
  'nodeText',
  'notes',
  'breadcrumb',
  'nodeIdPath',
  'content',
  'ocrText',
  'imageDescription',
  'imageDescriptionConfidence',
  'imageDescriptionFiltered',
  'isLeafNode',
  'depth',
  'sortPath',
  'attachmentFileName',
  'blobName',
  'blobUrl',
  'updatedByObjectId',
  'updatedByUserDetails',
  'updatedAt',
  'createdAt',
];

function getRequiredSearchConfig() {
  if (!searchEndpoint) {
    throw new Error('Azure Search endpoint env var is not configured');
  }

  if (!searchIndexName) {
    throw new Error('Azure Search index name env var is not configured');
  }

  if (!searchQueryKey) {
    throw new Error('Azure Search query key env var is not configured');
  }

  return {
    endpoint: searchEndpoint.replace(/\/$/, ''),
    indexName: searchIndexName,
    queryKey: searchQueryKey,
  };
}

function getSearchIndexerConfig(indexerName) {
  if (!searchEndpoint) {
    return { isConfigured: false, reason: 'Azure Search endpoint env var is not configured' };
  }

  if (!searchAdminKey) {
    return { isConfigured: false, reason: 'Azure Search admin key env var is not configured' };
  }

  if (!indexerName) {
    return { isConfigured: false, reason: 'Azure Search indexer name env var is not configured' };
  }

  return {
    isConfigured: true,
    endpoint: searchEndpoint.replace(/\/$/, ''),
    adminKey: searchAdminKey,
    indexerName,
  };
}

function getRequiredSearchWriteConfig() {
  if (!searchEndpoint) {
    throw new Error('Azure Search endpoint env var is not configured');
  }

  if (!searchIndexName) {
    throw new Error('Azure Search index name env var is not configured');
  }

  if (!searchAdminKey) {
    throw new Error('Azure Search admin key env var is not configured');
  }

  return {
    endpoint: searchEndpoint.replace(/\/$/, ''),
    indexName: searchIndexName,
    adminKey: searchAdminKey,
  };
}

function encodeSearchKey(value) {
  const normalizedValue = String(value ?? '');

  if (!normalizedValue) {
    return '';
  }

  // Azure AI Search blob indexers use the default base64Encode mapping,
  // which follows ASP.NET UrlTokenEncode semantics rather than plain
  // base64url. The final character stores how many '=' padding characters
  // were removed, so direct delete operations must generate the same key.
  const base64Value = Buffer.from(normalizedValue, 'utf8').toString('base64');
  let endPosition = base64Value.length;

  while (endPosition > 0 && base64Value[endPosition - 1] === '=') {
    endPosition -= 1;
  }

  const encodedCharacters = new Array(endPosition + 1);
  encodedCharacters[endPosition] = String(base64Value.length - endPosition);

  for (let index = 0; index < endPosition; index += 1) {
    const currentCharacter = base64Value[index];

    if (currentCharacter === '+') {
      encodedCharacters[index] = '-';
    } else if (currentCharacter === '/') {
      encodedCharacters[index] = '_';
    } else {
      encodedCharacters[index] = currentCharacter;
    }
  }

  return encodedCharacters.join('');
}

function chunkValues(values, chunkSize) {
  const chunks = [];

  for (let startIndex = 0; startIndex < values.length; startIndex += chunkSize) {
    chunks.push(values.slice(startIndex, startIndex + chunkSize));
  }

  return chunks;
}

export function buildTreeNodeSearchDocumentId(treeId, nodeId) {
  return `node-${treeId}-${nodeId}`;
}

export function buildAttachmentSearchDocumentId(blobUrl) {
  const normalizedBlobUrl = String(blobUrl ?? '').trim();

  if (!normalizedBlobUrl) {
    return null;
  }

  return encodeSearchKey(normalizedBlobUrl);
}

function getSourceDocumentId(documentId) {
  if (documentId.startsWith('node-')) {
    return documentId;
  }
  const decoded = Buffer.from(documentId.slice(0, -1).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  if (!decoded || encodeSearchKey(decoded) !== documentId) {
    throw new Error('Invalid attachment search document ID during chunk purge');
  }
  return decoded;
}

async function deleteSearchChunks(config, documentIds) {
  if (!searchChunkIndexName) {
    throw new Error('Azure Search chunk index name env var is not configured');
  }
  let deletedChunkCount = 0;
  for (const batch of chunkValues(documentIds.map(getSourceDocumentId), 25)) {
    const sourceFilter = batch.map((id) => `sourceDocumentId eq '${escapeODataString(id)}'`).join(' or ');
    let cursor = '';
    while (true) {
      const response = await fetch(
        `${config.endpoint}/indexes/${encodeURIComponent(searchChunkIndexName)}/docs/search?api-version=${SEARCH_API_VERSION}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': config.adminKey },
          body: JSON.stringify({
            search: '*', top: 500, select: 'chunkId,sourceDocumentId', orderby: 'chunkId asc',
            filter: `(${sourceFilter})${cursor ? ` and chunkId gt '${escapeODataString(cursor)}'` : ''}`,
          }),
          cache: 'no-store',
        },
      );
      if (!response.ok) {
        throw new Error(`Azure Search chunk purge lookup failed (${response.status}): ${await response.text()}`);
      }
      const payload = await response.json();
      if (!Array.isArray(payload.value)) {
        throw new Error('Azure Search chunk purge lookup returned an invalid response');
      }
      if (payload.value.length === 0) break;
      for (const chunk of payload.value) {
        if (!chunk.chunkId || (cursor && chunk.chunkId <= cursor) || !batch.includes(chunk.sourceDocumentId)) {
          throw new Error('Azure Search chunk purge returned an unexpected source identity');
        }
      }
      const ids = payload.value.map((chunk) => chunk.chunkId);
      const deletion = await fetch(
        `${config.endpoint}/indexes/${encodeURIComponent(searchChunkIndexName)}/docs/index?api-version=${SEARCH_API_VERSION}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': config.adminKey },
          body: JSON.stringify({ value: ids.map((chunkId) => ({ '@search.action': 'delete', chunkId })) }),
          cache: 'no-store',
        },
      );
      if (!deletion.ok) {
        throw new Error(`Azure Search chunk delete failed (${deletion.status}): ${await deletion.text()}`);
      }
      const result = await deletion.json();
      if (!Array.isArray(result.value) || result.value.length !== ids.length
        || new Set(result.value.map((entry) => entry.key)).size !== ids.length
        || result.value.some((entry) => entry.status !== true || !ids.includes(entry.key))) {
        throw new Error('Azure Search rejected chunk purge operations');
      }
      deletedChunkCount += ids.length;
      cursor = ids.at(-1);
    }
  }
  return deletedChunkCount;
}

export async function deleteSearchDocumentsById(documentIds) {
  const normalizedIds = Array.from(new Set(
    (Array.isArray(documentIds) ? documentIds : [])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean),
  ));

  if (normalizedIds.length === 0) {
    return {
      deletedDocumentCount: 0,
      batchCount: 0,
    };
  }

  const config = getRequiredSearchWriteConfig();
  const deletedChunkCount = await deleteSearchChunks(config, normalizedIds);
  const batches = chunkValues(normalizedIds, 500);
  const failures = [];

  for (const batch of batches) {
    const response = await fetch(
      `${config.endpoint}/indexes/${encodeURIComponent(config.indexName)}/docs/index?api-version=${SEARCH_API_VERSION}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': config.adminKey,
        },
        body: JSON.stringify({
          value: batch.map((id) => ({
            '@search.action': 'delete',
            id,
          })),
        }),
        cache: 'no-store',
      },
    );

    if (!response.ok) {
      const errorText = (await response.text()).trim();
      throw new Error(`Azure Search document delete failed (${response.status}): ${errorText || 'No error details were returned.'}`);
    }

    const payload = await response.json();
    if (!Array.isArray(payload.value) || payload.value.length !== batch.length
      || new Set(payload.value.map((result) => result.key)).size !== batch.length
      || payload.value.some((result) => !batch.includes(result.key))) {
      throw new Error('Azure Search document delete returned an invalid response');
    }
    const results = payload.value;

    results.forEach((result) => {
      const succeeded = result?.status === true && Number(result?.statusCode ?? 200) < 400;

      if (!succeeded) {
        failures.push({
          key: String(result?.key ?? ''),
          statusCode: Number(result?.statusCode ?? 0),
          errorMessage: String(result?.errorMessage ?? '').trim(),
        });
      }
    });
  }

  if (failures.length > 0) {
    const summary = failures
      .slice(0, 5)
      .map((failure) => `${failure.key || '<unknown>'} (${failure.statusCode || 'unknown'}${failure.errorMessage ? `: ${failure.errorMessage}` : ''})`)
      .join(', ');
    throw new Error(`Azure Search rejected ${failures.length} purge document delete operation(s): ${summary}`);
  }

  return {
    deletedDocumentCount: normalizedIds.length,
    batchCount: batches.length,
    deletedChunkCount,
  };
}

async function requestSearchIndexerOperation(indexerName, operationName) {
  const config = getSearchIndexerConfig(indexerName);

  if (!config.isConfigured) {
    return {
      status: 'skipped',
      reason: config.reason,
    };
  }

  const response = await fetch(
    `${config.endpoint}/indexers/${encodeURIComponent(config.indexerName)}/${operationName}?api-version=${SEARCH_API_VERSION}`,
    {
      method: 'POST',
      headers: {
        'api-key': config.adminKey,
      },
      cache: 'no-store',
    },
  );

  if (response.ok) {
    return {
      status: 'requested',
      operation: operationName,
      indexerName: config.indexerName,
    };
  }

  const errorText = (await response.text()).trim();

  if (response.status === 409) {
    return {
      status: 'already-running',
      operation: operationName,
      indexerName: config.indexerName,
      message: errorText || 'Azure Search reported that the indexer is already running.',
    };
  }

  throw new Error(`Azure Search indexer ${operationName} failed (${response.status}): ${errorText || 'No error details were returned.'}`);
}

export async function requestSearchIndexerRun(indexerName) {
  return requestSearchIndexerOperation(indexerName, 'run');
}

export async function requestSearchIndexerReset(indexerName) {
  return requestSearchIndexerOperation(indexerName, 'reset');
}

export async function requestTreeSqlIndexerRun() {
  return requestSearchIndexerRun(searchSqlIndexerName);
}

export async function requestTreeBlobIndexerRun() {
  return requestSearchIndexerRun(searchBlobIndexerName);
}

function escapeODataString(value) {
  return String(value).replace(/'/g, "''");
}

function normalizeAllowedTreeIds(allowedTreeIds) {
  return Array.isArray(allowedTreeIds)
    ? allowedTreeIds.map((value) => String(value ?? '').trim()).filter(Boolean)
    : [];
}

function buildAllowedTreeIdSet(allowedTreeIds) {
  return new Set(normalizeAllowedTreeIds(allowedTreeIds));
}

function createAllowedTreeInvariantError({ queryKind, treeId, itemId, itemType = 'document' }) {
  const normalizedQueryKind = String(queryKind ?? 'unknown_query').trim() || 'unknown_query';
  const normalizedTreeId = String(treeId ?? '').trim() || '<missing-tree-id>';
  const normalizedItemId = String(itemId ?? '').trim();

  return new Error(
    `Authorization invariant failed for ${normalizedQueryKind}: ${itemType} belongs to unauthorized treeId ${normalizedTreeId}${normalizedItemId ? ` (id: ${normalizedItemId})` : ''}`,
  );
}

function assertItemsWithinAllowedTrees({ items, allowedTreeIdSet, queryKind, itemType = 'document' }) {
  const normalizedItems = Array.isArray(items) ? items : [];

  for (const item of normalizedItems) {
    const normalizedTreeId = String(item?.treeId ?? '').trim();

    if (!normalizedTreeId || !allowedTreeIdSet.has(normalizedTreeId)) {
      throw createAllowedTreeInvariantError({
        queryKind,
        treeId: normalizedTreeId,
        itemId: item?.id ?? null,
        itemType,
      });
    }
    if (applicationIdentifier && String(item?.appIdentifier ?? '') !== applicationIdentifier) {
      throw new Error(`Authorization invariant failed for ${queryKind}: unexpected application`);
    }
  }
}

function buildAllowedTreeFilter(treeId, allowedTreeIds) {
  const normalizedAllowedTreeIds = normalizeAllowedTreeIds(allowedTreeIds);

  if (normalizedAllowedTreeIds.length === 0) {
    return "treeId eq '__no_tree_access__'";
  }

  if (treeId) {
    const normalizedTreeId = String(treeId);

    if (!normalizedAllowedTreeIds.includes(normalizedTreeId)) {
      return "treeId eq '__no_tree_access__'";
    }

    return `treeId eq '${escapeODataString(normalizedTreeId)}'`;
  }

  return `search.in(treeId, '${normalizedAllowedTreeIds.map(escapeODataString).join(',')}', ',')`;
}

function buildFilter({ treeId, allowedTreeIds }) {
  const clauses = [buildAllowedTreeFilter(treeId, allowedTreeIds)];

  if (applicationIdentifier) {
    clauses.push(`appIdentifier eq '${escapeODataString(applicationIdentifier)}'`);
  }

  return clauses.join(' and ');
}

function normalizeTop(value, fallbackTop) {
  const parsedValue = Number.parseInt(value, 10);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallbackTop;
  }

  return Math.min(parsedValue, MAX_TOP);
}

function buildSummaryText(value, maxLength = 220) {
  const normalizedText = String(value ?? '').replace(/\s+/g, ' ').trim();

  if (!normalizedText) {
    return null;
  }

  if (normalizedText.length <= maxLength) {
    return normalizedText;
  }

  return `${normalizedText.slice(0, maxLength - 3)}...`;
}

function normalizeSearchDocument(document) {
  return {
    ...document,
    score: document['@search.score'] ?? null,
    highlights: document['@search.highlights'] ?? null,
  };
}

function addAttachmentMatchSource(documents, matchSource) {
  return documents.map((document) => ({
    ...document,
    attachmentMatchSource: matchSource,
  }));
}

function getFirstHighlightValue(highlights, fieldNames) {
  const normalizedHighlights = highlights && typeof highlights === 'object' ? highlights : null;

  if (!normalizedHighlights) {
    return null;
  }

  for (const fieldName of fieldNames) {
    const snippets = Array.isArray(normalizedHighlights[fieldName])
      ? normalizedHighlights[fieldName].map((value) => String(value ?? '').trim()).filter(Boolean)
      : [];

    if (snippets.length > 0) {
      return snippets[0];
    }
  }

  return null;
}

function buildHighlightSnippet(highlights, fieldNames, fallbackText) {
  const highlightValue = getFirstHighlightValue(highlights, fieldNames);

  if (highlightValue) {
    return buildSummaryText(highlightValue);
  }

  return buildSummaryText(fallbackText);
}

function getSearchTokens(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function escapeLuceneRegexValue(value) {
  return String(value ?? '').replace(/[\\/.*+?^${}()|[\]{}-]/g, '\\$&');
}

function buildAttachmentFileNameRegexQuery(searchText) {
  const tokens = getSearchTokens(searchText);

  if (tokens.length === 0) {
    return null;
  }

  return tokens
    .map((token) => `attachmentFileName:/.*${escapeLuceneRegexValue(token)}.*/`)
    .join(' AND ');
}

function mergeSearchDocuments(...documentGroups) {
  const documentsById = new Map();

  documentGroups.forEach(({ documents, weight = 1 }) => {
    const seenIds = new Set();
    let rank = 0;
    documents.forEach((document) => {
      if (!document?.id || seenIds.has(document.id)) {
        return;
      }

      seenIds.add(document.id);
      rank += 1;
      const existing = documentsById.get(document.id);
      // Fuse result positions, never independent Azure scores.
      documentsById.set(document.id, {
        ...document,
        ...existing,
        score: (existing?.score ?? 0) + weight / (60 + rank),
        searchScore: existing?.searchScore ?? document.score,
        highlights: { ...document.highlights, ...existing?.highlights },
      });
    });
  });

  return Array.from(documentsById.values()).sort(compareSearchResults);
}

function compareSearchResults(left, right) {
  return (right.score ?? -Infinity) - (left.score ?? -Infinity)
    || String(left.id).localeCompare(String(right.id));
}

function buildNodeHighlightInfo(document) {
  if (!document) {
    return { text: null, source: null };
  }

  const sourceByField = [
    { fieldName: 'content', source: 'notes' },
    { fieldName: 'title', source: 'title' },
    { fieldName: 'breadcrumb', source: 'path' },
  ];

  for (const { fieldName, source } of sourceByField) {
    const snippet = buildHighlightSnippet(document.highlights, [fieldName], null);

    if (snippet) {
      return { text: snippet, source };
    }
  }

  const notes = buildSummaryText(document.notes);
  return { text: notes, source: notes ? 'notes' : null };
}

function buildAttachmentHighlightInfo(document) {
  if (!document) {
    return { text: null, source: null };
  }

  const sourceByField = [
    { fieldName: 'content', source: 'content' },
    { fieldName: 'ocrText', source: 'ocrText' },
    { fieldName: 'imageDescriptionFiltered', source: 'imageDescription' },
    { fieldName: 'attachmentFileName', source: 'fileName' },
  ];

  for (const { fieldName, source } of sourceByField) {
    const snippet = buildHighlightSnippet(document.highlights, [fieldName], null);

    if (snippet) {
      return { text: snippet, source };
    }
  }

  return { text: null, source: document.attachmentMatchSource || null };
}

function buildDebugSearchHitSnapshot(document) {
  if (!document || typeof document !== 'object') {
    return null;
  }

  const {
    '@search.score': _rawSearchScore,
    '@search.highlights': _rawSearchHighlights,
    ...debugDocument
  } = document;

  return {
    ...debugDocument,
  };
}

function buildDebugSearchExecution({
  kind,
  query,
  top,
  filter,
  searchFields,
  scoringProfile = null,
  queryType = null,
  searchMode = null,
  vectorQueries = null,
  rankWeight = 1,
  results,
}) {
  return {
    kind,
    query,
    top,
    filter,
    searchFields,
    scoringProfile,
    queryType,
    searchMode,
    rankWeight,
    ...(vectorQueries ? { vectorQueries, vectorFilterMode: 'preFilter' } : {}),
    resultCount: Array.isArray(results) ? results.length : 0,
    results: Array.isArray(results)
      ? results.map((document) => buildDebugSearchHitSnapshot(document)).filter(Boolean)
      : [],
  };
}

async function executeSearchQuery({
  endpoint,
  indexName,
  queryKey,
  searchText,
  filter,
  top,
  searchFields,
  scoringProfile = null,
  queryType = null,
  searchMode = 'all',
  vectorQueries = null,
  selectFields = SEARCH_SELECT_FIELDS,
}) {
  const response = await fetch(
    `${endpoint}/indexes/${encodeURIComponent(indexName)}/docs/search?api-version=${SEARCH_API_VERSION}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': queryKey,
      },
      body: JSON.stringify({
        top,
        filter,
        ...(searchText !== undefined ? {
          search: searchText,
          searchMode,
          searchFields: searchFields.join(','),
          highlight: searchFields.join(','),
          highlightPreTag: HIGHLIGHT_PRE_TAG,
          highlightPostTag: HIGHLIGHT_POST_TAG,
        } : {}),
        ...(queryType ? { queryType } : {}),
        ...(scoringProfile ? { scoringProfile } : {}),
        ...(vectorQueries ? { vectorQueries, vectorFilterMode: 'preFilter' } : {}),
        select: selectFields.join(','),
      }),
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Azure Search query failed (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload.value)) {
    throw new Error('Azure Search query returned an invalid response');
  }
  return payload.value.map(normalizeSearchDocument);
}

async function hydrateChunkResults({ chunks, config, baseFilter, allowedTreeIdSet, includeVectorContext }) {
  const sourceIds = new Map();
  for (const chunk of chunks) {
    const sourceId = String(chunk.sourceDocumentId ?? '').trim();
    if (!sourceId || !chunk.nodeId || !['node', 'attachment'].includes(chunk.sourceType)) {
      throw new Error('Azure Search returned a chunk without a valid source identity');
    }
    sourceIds.set(chunk, chunk.sourceType === 'attachment'
      ? buildAttachmentSearchDocumentId(sourceId)
      : sourceId);
  }
  const ids = Array.from(new Set(sourceIds.values()));
  if (ids.length === 0) {
    return [];
  }
  const documents = await executeSearchQuery({
    ...config,
    searchText: '*',
    top: ids.length,
    filter: `${baseFilter} and (${ids.map((id) => `id eq '${escapeODataString(id)}'`).join(' or ')})`,
    searchFields: NODE_SEARCH_FIELDS,
  });
  assertItemsWithinAllowedTrees({
    items: documents, allowedTreeIdSet, queryKind: 'chunk_source_lookup',
  });
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  return chunks.map((chunk) => {
    const document = documentsById.get(sourceIds.get(chunk));
    if (!document) {
      throw new Error('Azure Search hybrid source document is missing; check indexer status');
    }
    if (String(document.treeId) !== String(chunk.treeId)
      || String(document.nodeId) !== String(chunk.nodeId)
      || document.sourceType !== chunk.sourceType) {
      throw new Error('Authorization invariant failed: hybrid chunk and source identities differ');
    }
    return includeVectorContext
      ? { ...document, vectorContext: String(chunk.content ?? '').trim() }
      : document;
  });
}

function filterDeepestResults(results) {
  return results.filter((result, _, allResults) => {
    if (result.sourceType !== 'node' || !result.sortPath || !result.treeId) {
      return true;
    }

    const resultSortPathPrefix = `${result.sortPath}-`;

    return !allResults.some((candidate) => {
      if (candidate === result) {
        return false;
      }

      if (String(candidate.treeId) !== String(result.treeId)) {
        return false;
      }

      if (!candidate.sortPath || String(candidate.nodeId) === String(result.nodeId)) {
        return false;
      }

      return String(candidate.sortPath).startsWith(resultSortPathPrefix)
        && (candidate.score ?? -Infinity) > (result.score ?? -Infinity);
    });
  });
}

function groupResultsByNode(results) {
  const groupedResults = new Map();

  results.forEach((result) => {
    const groupKey = `${result.treeId}::${result.nodeId}`;
    const existingGroup = groupedResults.get(groupKey);

    if (!existingGroup) {
      const isNodeDocument = result.sourceType === 'node';

      groupedResults.set(groupKey, {
        id: groupKey,
        appIdentifier: result.appIdentifier,
        treeId: result.treeId,
        nodeId: result.nodeId,
        parentNodeId: result.parentNodeId ?? null,
        score: result.score ?? null,
        sourceTypes: [result.sourceType].filter(Boolean),
        documents: [result],
        primaryDocument: result,
        nodeDocument: isNodeDocument ? result : null,
        attachmentDocuments: isNodeDocument ? [] : [result],
      });
      return;
    }

    existingGroup.documents.push(result);

    if (result.sourceType && !existingGroup.sourceTypes.includes(result.sourceType)) {
      existingGroup.sourceTypes.push(result.sourceType);
    }

    if (result.sourceType === 'node') {
      existingGroup.nodeDocument = existingGroup.nodeDocument ?? result;
    } else if (result.sourceType === 'attachment') {
      existingGroup.attachmentDocuments.push(result);
    }

    if ((result.score ?? -Infinity) > (existingGroup.score ?? -Infinity)) {
      existingGroup.score = result.score ?? null;
      existingGroup.primaryDocument = result;
    }
  });

  return Array.from(groupedResults.values()).sort(compareSearchResults);
}

async function fetchNodeDocumentsForGroups({ endpoint, indexName, queryKey, groups, allowedTreeIdSet }) {
  assertItemsWithinAllowedTrees({
    items: groups,
    allowedTreeIdSet,
    queryKind: 'node_enrichment_groups',
    itemType: 'group',
  });

  const missingNodeGroups = groups.filter((group) => {
    return !group.nodeDocument && group.treeId && group.nodeId;
  });

  if (missingNodeGroups.length === 0) {
    return new Map();
  }

  const nodePairFilter = missingNodeGroups
    .map((group) => {
      return `(treeId eq '${escapeODataString(group.treeId)}' and nodeId eq '${escapeODataString(group.nodeId)}')`;
    })
    .join(' or ');
  const filterClauses = [`sourceType eq 'node'`, `(${nodePairFilter})`];

  if (applicationIdentifier) {
    filterClauses.push(`appIdentifier eq '${escapeODataString(applicationIdentifier)}'`);
  }

  const response = await fetch(
    `${endpoint}/indexes/${encodeURIComponent(indexName)}/docs/search?api-version=${SEARCH_API_VERSION}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': queryKey,
      },
      body: JSON.stringify({
        search: '*',
        top: missingNodeGroups.length,
        searchMode: 'all',
        filter: filterClauses.join(' and '),
        select: SEARCH_SELECT_FIELDS.join(','),
      }),
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Azure Search node lookup failed (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload.value)) {
    throw new Error('Azure Search node lookup returned an invalid response');
  }
  const nodeDocuments = payload.value.map(normalizeSearchDocument);

  assertItemsWithinAllowedTrees({
    items: nodeDocuments,
    allowedTreeIdSet,
    queryKind: 'node_enrichment',
  });

  return new Map(
    nodeDocuments.map((document) => [`${document.treeId}::${document.nodeId}`, document]),
  );
}

function finalizeGroupedResults(groups) {
  return groups.map((group) => {
    const attachmentDocuments = group.attachmentDocuments
      .slice()
      .sort(compareSearchResults);
    const nodeDocument = group.nodeDocument ?? null;
    const matchedNodeDocument = group.documents.find((document) => document.sourceType === 'node') ?? null;
    const preferredDocument = nodeDocument ?? group.primaryDocument;
    const nodeHighlight = buildNodeHighlightInfo(matchedNodeDocument);
    const attachmentSummaries = attachmentDocuments.map((attachmentDocument) => ({
      ...(function buildAttachmentSummary() {
        const attachmentHighlight = buildAttachmentHighlightInfo(attachmentDocument);

        return {
          id: attachmentDocument.id,
          fileName: attachmentDocument.attachmentFileName || 'Attachment',
          blobName: attachmentDocument.blobName || null,
          blobUrl: attachmentDocument.blobUrl || null,
          updatedByObjectId: attachmentDocument.updatedByObjectId || null,
          updatedByUserDetails: attachmentDocument.updatedByUserDetails || null,
          updatedAt: attachmentDocument.updatedAt || null,
          createdAt: attachmentDocument.createdAt || null,
          matchSource: attachmentHighlight.source || 'content',
          score: attachmentDocument.score ?? null,
          vectorContext: attachmentDocument.vectorContext ?? null,
          summary: attachmentHighlight.text
            || buildSummaryText(
              attachmentDocument.content
                || attachmentDocument.ocrText
                || attachmentDocument.imageDescriptionFiltered
                || attachmentDocument.imageDescription
                || attachmentDocument.attachmentFileName,
            )
            || 'No preview text is available for this attachment match.',
        };
      }()),
    }));

    return {
      ...group,
      title: preferredDocument?.title
        || preferredDocument?.nodeText
        || attachmentDocuments[0]?.attachmentFileName
        || 'Untitled result',
      treeDisplayName: preferredDocument?.treeDisplayName || null,
      breadcrumb: preferredDocument?.breadcrumb
        || preferredDocument?.treeDisplayName
        || `Tree ${group.treeId}`,
      nodeIdPath: preferredDocument?.nodeIdPath || null,
      updatedByObjectId: preferredDocument?.updatedByObjectId || null,
      updatedByUserDetails: preferredDocument?.updatedByUserDetails || null,
      updatedAt: preferredDocument?.updatedAt || null,
      nodeScore: matchedNodeDocument?.score ?? 0,
      nodeDocument,
      nodeHighlight: nodeHighlight.text,
      nodeHighlightSource: nodeHighlight.source,
      vectorContext: matchedNodeDocument?.vectorContext ?? null,
      attachmentDocuments,
      attachmentSummaries,
    };
  }).sort(compareSearchResults);
}

export async function searchTreeContent({
  searchText,
  treeId,
  top,
  allowedTreeIds,
  defaultTop = DEFAULT_SEARCH_PAGE_TOP,
  includeExecutedSearches = false,
  searchMode = 'all',
}) {
  const trimmedSearchText = String(searchText ?? '').trim();

  if (!trimmedSearchText) {
    return {
      count: 0,
      results: [],
    };
  }

  const normalizedAllowedTreeIds = normalizeAllowedTreeIds(allowedTreeIds);
  if (normalizedAllowedTreeIds.length === 0
    || (treeId && !normalizedAllowedTreeIds.includes(String(treeId)))) {
    return { count: 0, results: [] };
  }
  const config = getRequiredSearchConfig();
  const { endpoint, indexName, queryKey } = config;
  if (!searchChunkIndexName) {
    throw new Error('Azure Search chunk index name env var is not configured');
  }
  const normalizedTopValue = normalizeTop(top, defaultTop);
  const allowedTreeIdSet = buildAllowedTreeIdSet(treeId ? [String(treeId)] : normalizedAllowedTreeIds);
  const baseFilter = buildFilter({ treeId, allowedTreeIds: normalizedAllowedTreeIds });
  const attachmentFileNameRegexQuery = buildAttachmentFileNameRegexQuery(trimmedSearchText);
  const hasExplicitSyntax = /["()+|\\*]|(^|\s)-\S/u.test(trimmedSearchText);
  const vectorQueries = hasExplicitSyntax ? null : [{
    kind: 'text',
    text: trimmedSearchText,
    fields: 'embedding',
    k: SEARCH_CANDIDATE_TOP,
  }];
  const [nodeResults, attachmentResults, attachmentFileNameResults, chunkResults] = await Promise.all([
    executeSearchQuery({
      endpoint,
      indexName,
      queryKey,
      searchText: trimmedSearchText,
      top: SEARCH_CANDIDATE_TOP,
      filter: `${baseFilter} and sourceType eq 'node'`,
      searchFields: NODE_SEARCH_FIELDS,
      scoringProfile: NODE_SCORING_PROFILE,
      searchMode,
    }),
    executeSearchQuery({
      endpoint,
      indexName,
      queryKey,
      searchText: trimmedSearchText,
      top: SEARCH_CANDIDATE_TOP,
      filter: `${baseFilter} and sourceType eq 'attachment'`,
      searchFields: ATTACHMENT_SEARCH_FIELDS,
      searchMode,
    }),
    attachmentFileNameRegexQuery
      ? executeSearchQuery({
        endpoint,
        indexName,
        queryKey,
        searchText: attachmentFileNameRegexQuery,
        top: SEARCH_CANDIDATE_TOP,
        filter: `${baseFilter} and sourceType eq 'attachment'`,
        searchFields: ['attachmentFileName'],
        queryType: 'full',
      })
      : Promise.resolve([]),
    executeSearchQuery({
      endpoint,
      indexName: searchChunkIndexName,
      queryKey,
      searchText: vectorQueries ? undefined : trimmedSearchText,
      top: SEARCH_CANDIDATE_TOP,
      filter: `${baseFilter} and (sourceType eq 'node' or sourceType eq 'attachment')`,
      searchFields: NODE_SEARCH_FIELDS,
      searchMode,
      vectorQueries,
      selectFields: ['chunkId', 'sourceDocumentId', 'sourceType', 'appIdentifier', 'treeId', 'nodeId', 'content'],
    }),
  ]);
  assertItemsWithinAllowedTrees({
    items: nodeResults,
    allowedTreeIdSet,
    queryKind: 'node_content',
  });
  assertItemsWithinAllowedTrees({
    items: attachmentResults,
    allowedTreeIdSet,
    queryKind: 'attachment_content',
  });
  assertItemsWithinAllowedTrees({
    items: attachmentFileNameResults,
    allowedTreeIdSet,
    queryKind: 'attachment_file_name',
  });
  assertItemsWithinAllowedTrees({
    items: chunkResults, allowedTreeIdSet, queryKind: vectorQueries ? 'vector_chunks' : 'chunk_content',
  });
  const chunkDocuments = await hydrateChunkResults({
    chunks: chunkResults, config, baseFilter, allowedTreeIdSet,
    includeVectorContext: Boolean(vectorQueries),
  });
  const normalizedResults = mergeSearchDocuments(
    { documents: nodeResults },
    { documents: attachmentResults },
    { documents: chunkDocuments, weight: vectorQueries ? VECTOR_RANK_WEIGHT : 1 },
    { documents: addAttachmentMatchSource(attachmentFileNameResults, 'fileName') },
  );
  const filteredResults = filterDeepestResults(normalizedResults);
  const groupedResults = groupResultsByNode(filteredResults);
  const nodeDocumentsByGroupKey = await fetchNodeDocumentsForGroups({
    endpoint,
    indexName,
    queryKey,
    groups: groupedResults,
    allowedTreeIdSet,
  });
  const enrichedGroups = groupedResults.map((group) => {
    const nodeDocument = nodeDocumentsByGroupKey.get(group.id);

    if (!nodeDocument) {
      return group;
    }

    return {
      ...group,
      parentNodeId: group.parentNodeId ?? nodeDocument.parentNodeId ?? null,
      nodeDocument,
    };
  });
  const finalizedGroups = finalizeGroupedResults(enrichedGroups);
  const finalizedResults = finalizedGroups.slice(0, normalizedTopValue);

  const executedSearches = includeExecutedSearches
    ? [
      buildDebugSearchExecution({
        kind: 'node_content',
        query: trimmedSearchText,
        top: SEARCH_CANDIDATE_TOP,
        filter: `${baseFilter} and sourceType eq 'node'`,
        searchFields: NODE_SEARCH_FIELDS,
        scoringProfile: NODE_SCORING_PROFILE,
        searchMode,
        results: nodeResults,
      }),
      buildDebugSearchExecution({
        kind: 'attachment_content',
        query: trimmedSearchText,
        top: SEARCH_CANDIDATE_TOP,
        filter: `${baseFilter} and sourceType eq 'attachment'`,
        searchFields: ATTACHMENT_SEARCH_FIELDS,
        searchMode,
        results: attachmentResults,
      }),
      ...(attachmentFileNameRegexQuery
        ? [buildDebugSearchExecution({
          kind: 'attachment_file_name',
          query: attachmentFileNameRegexQuery,
          top: SEARCH_CANDIDATE_TOP,
          filter: `${baseFilter} and sourceType eq 'attachment'`,
          searchFields: ['attachmentFileName'],
          queryType: 'full',
          searchMode: 'all',
          results: addAttachmentMatchSource(attachmentFileNameResults, 'fileName'),
        })]
        : []),
      buildDebugSearchExecution({
        kind: vectorQueries ? 'vector_chunks' : 'chunk_content',
        query: trimmedSearchText,
        top: SEARCH_CANDIDATE_TOP,
        filter: `${baseFilter} and (sourceType eq 'node' or sourceType eq 'attachment')`,
        searchFields: vectorQueries ? [] : NODE_SEARCH_FIELDS,
        searchMode: vectorQueries ? null : searchMode,
        rankWeight: vectorQueries ? VECTOR_RANK_WEIGHT : 1,
        vectorQueries,
        results: chunkResults,
      }),
    ]
    : undefined;

  return {
    count: finalizedResults.length,
    results: finalizedResults,
    ...(executedSearches ? { executedSearches } : {}),
  };
}

export {
  DEFAULT_SEARCH_PAGE_TOP,
  DEFAULT_TOOL_TOP,
  MAX_TOP,
};