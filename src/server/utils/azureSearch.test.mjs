import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import test from 'node:test';

process.env.AZURE_SEARCH_ENDPOINT = 'https://search.example.test';
process.env.AZURE_SEARCH_INDEX_NAME = 'documents';
process.env.AZURE_SEARCH_CHUNK_INDEX_NAME = 'chunks';
process.env.AZURE_SEARCH_QUERY_KEY = 'test-query-key';
process.env.AZURE_SEARCH_ADMIN_KEY = 'test-admin-key';
process.env.APPLICATION_IDENTIFIER = 'test-app';

const {
  searchTreeContent, buildAttachmentSearchDocumentId, deleteSearchDocumentsById,
} = await import('./azureSearch.js');
const require = createRequire(import.meta.url);
const functionSearch = require('../../../../functions/src/lib/azureSearch.js');
registerHooks({
  resolve(specifier, context, nextResolve) {
    const stubs = {
      'next/server': 'export const NextResponse = { json: (body, options) => Response.json(body, options) };',
      '@/server/utils/auth': 'export const parseClientPrincipal = () => null;',
      '@/server/utils/tree/treeCatalog': 'export const getAllowedTreeIds = async () => ["1"];',
    };
    if (stubs[specifier]) {
      return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../../${specifier.slice(2)}.js`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { createTreeSearchToolHandler } = await import('./agentOrchestration/agents/knowledgeTrees/lanes/retrieval/tools/treeSearchTools/index.js');
const { GET } = await import('../../app/api/search/route.js');

const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
const node = (nodeId, extra = {}) => ({
  id: `node-1-${nodeId}`, treeId: '1', nodeId: String(nodeId), sourceType: 'node',
  appIdentifier: 'test-app', title: `Topic ${nodeId}`, notes: 'Stored note evidence.',
  content: 'Stored note evidence.', sortPath: String(nodeId), '@search.score': 1,
  ...extra,
});
const chunk = (document, extra = {}) => ({
  chunkId: `chunk-${document.id}`, treeId: document.treeId, nodeId: document.nodeId,
  sourceType: document.sourceType, appIdentifier: document.appIdentifier,
  sourceDocumentId: document.sourceType === 'attachment' ? document.blobUrl : document.id,
  content: document.content, '@search.score': 0.02, ...extra,
});

function mockSearch(t, {
  nodes = [], attachments = [], filenames = [], chunks = [], sources = [], enriched = [],
  intercept = null, reverseDelay = false,
} = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    const override = intercept?.(url, body);
    if (override) return override;
    if (reverseDelay) await new Promise((resolve) => setTimeout(resolve, url.includes('/chunks/') ? 1 : 5));
    if (url.includes('/chunks/')) return json({ value: chunks });
    if (body.search === '*' && /\bid eq '/u.test(body.filter)) return json({ value: sources });
    if (body.search === '*') return json({ value: enriched });
    if (body.queryType === 'full') return json({ value: filenames });
    return json({ value: body.filter.endsWith("sourceType eq 'node'") ? nodes : attachments });
  });
  return calls;
}

const search = (extra = {}) => searchTreeContent({
  searchText: 'a natural question', allowedTreeIds: ['1'], searchMode: 'any', ...extra,
});

test('Danish semantic matches survive without exact-token overlap and use filtered integrated vectors', async (t) => {
  const document = node(1, {
    notes: 'Softbaits i 10 til 15 cm rammer ofte sandartens foretrukne byttestørrelse i danske søer',
  });
  const calls = mockSearch(t, { chunks: [chunk(document)], sources: [document] });
  const result = await search({ searchText: 'softbait sandart størrelse', includeExecutedSearches: true });
  assert.equal(result.count, 1);
  assert.equal(result.results[0].nodeDocument.notes, document.notes);
  assert.equal(result.results[0].nodeHighlight, document.notes);
  assert.equal('queryTokenCoverage' in result.results[0], false);
  const vector = calls.find(({ url }) => url.includes('/chunks/')).body;
  assert.deepEqual(vector.vectorQueries, [{
    kind: 'text', text: 'softbait sandart størrelse', fields: 'embedding', k: 50,
  }]);
  assert.equal(vector.search, undefined);
  assert.equal(vector.highlight, undefined);
  assert.equal(vector.vectorFilterMode, 'preFilter');
  assert.match(vector.filter, /search.in\(treeId, '1'/);
  assert.match(vector.filter, /appIdentifier eq 'test-app'/);
  assert.equal(vector.select.split(',').includes('embedding'), false);
  assert.equal(vector.queryType, undefined);
  assert.equal(result.results[0].vectorContext, document.content);
  assert.equal(result.executedSearches.at(-1).kind, 'vector_chunks');
  assert.equal(result.executedSearches.at(-1).rankWeight, 2);
  assert.equal(result.executedSearches.length, 4);
  assert.equal(result.executedSearches.filter(({ resultCount }) => resultCount === 0).length, 3);
  assert.ok(calls.every(({ body }) => body.filter.includes("appIdentifier eq 'test-app'")));
});

test('Danish and English questions use the same path and retain original source evidence', async (t) => {
  const document = node(1, { notes: 'Zander often prefer prey measuring ten to fifteen centimetres.' });
  mockSearch(t, { chunks: [chunk(document)], sources: [document] });
  for (const searchText of ['Hvilken størrelse agn til sandart?', 'What lure size is suitable?']) {
    const result = await search({ searchText });
    assert.equal(result.results[0].nodeDocument.notes, document.notes);
    assert.equal(result.executedSearches, undefined);
    assert.equal(result.tokenCoverageFilter, undefined);
  }
});

test('rank fusion deduplicates source chunks, retains complementary highlights and is completion-order independent', async (t) => {
  const one = node(1, { '@search.score': 100000, '@search.highlights': { content: ['[[H]]Evidence[[/H]]'] } });
  const two = node(2, { '@search.score': 0.0001 });
  const options = {
    nodes: [one, two],
    chunks: [
      chunk(two, { content: 'Best matching passage.' }),
      chunk(two, { chunkId: 'second-chunk', content: 'Another passage from the same source.' }),
      chunk(one),
    ],
    sources: [one, two],
  };
  mockSearch(t, options);
  const first = await search();
  assert.equal(first.count, 2);
  assert.equal(first.results[0].nodeId, '2');
  assert.equal(first.results[0].score, 1 / 62 + 2 / 61);
  assert.equal(first.results[0].vectorContext, 'Best matching passage.');
  assert.equal(first.results[1].nodeHighlight, '[[H]]Evidence[[/H]]');
  t.mock.restoreAll();
  mockSearch(t, { ...options, reverseDelay: true });
  const second = await search();
  assert.deepEqual(second.results.map(({ id, score }) => ({ id, score })),
    first.results.map(({ id, score }) => ({ id, score })));
});

test('vector ranks receive twice the keyword contribution in a single fusion', async (t) => {
  const documents = Array.from({ length: 20 }, (_, i) => node(i + 1));
  const target = documents.at(-1);
  const rankedChunks = [target, ...documents.slice(0, -1)].map((document) => chunk(document));
  mockSearch(t, { nodes: documents, chunks: rankedChunks, sources: documents });
  const result = await search();
  assert.equal(result.results[5].nodeId, target.nodeId);
  assert.equal(result.results[5].score, 1 / 80 + 2 / 61);
});

test('attachment chunks hydrate complete OCR and filtered captions and enrich their owning node', async (t) => {
  const blobUrl = 'https://storage.example.test/files/fish.png';
  const attachment = {
    ...node(3), id: buildAttachmentSearchDocumentId(blobUrl), sourceType: 'attachment',
    blobUrl, blobName: 'fish.png', attachmentFileName: 'Fisk.png', content: '',
    ocrText: ['Målt længde: 12 cm'], imageDescriptionFiltered: ['En fisk'],
  };
  const calls = mockSearch(t, {
    chunks: [chunk(attachment, { content: 'Matched OCR and filtered caption.' })],
    sources: [attachment], enriched: [node(3)],
  });
  const result = await search();
  assert.equal(result.results[0].attachmentDocuments[0].id, attachment.id);
  assert.equal(result.results[0].vectorContext, null);
  assert.equal(result.results[0].attachmentSummaries[0].vectorContext, 'Matched OCR and filtered caption.');
  assert.deepEqual(result.results[0].attachmentDocuments[0].ocrText, attachment.ocrText);
  assert.equal(result.results[0].attachmentSummaries[0].summary, 'Målt længde: 12 cm');
  assert.equal(result.results[0].nodeDocument.id, 'node-1-3');
  const lookup = calls.find(({ body }) => body.search === '*' && /\bid eq '/u.test(body.filter));
  assert.ok(lookup.body.filter.includes(attachment.id));
});

test('filename matching remains independent, Unicode-aware and deduplicated', async (t) => {
  const file = {
    ...node(2), id: 'file-2', sourceType: 'attachment', attachmentFileName: 'STØRRELSE.pdf',
    '@search.highlights': { attachmentFileName: ['[[H]]STØRRELSE[[/H]].pdf'] },
  };
  const calls = mockSearch(t, { attachments: [file], filenames: [file], enriched: [node(2)] });
  const result = await search({ searchText: 'Størrelse' });
  assert.equal(result.count, 1);
  assert.equal(result.results[0].attachmentDocuments.length, 1);
  assert.match(calls.find(({ body }) => body.queryType === 'full').body.search, /størrelse/);
  assert.equal(result.results[0].attachmentSummaries[0].matchSource, 'fileName');
});

test('a weak semantic descendant cannot suppress a stronger exact ancestor', async (t) => {
  const parent = node(1, { sortPath: '01' });
  const child = node(2, { sortPath: '01-01' });
  mockSearch(t, { nodes: [parent], chunks: [chunk(parent), chunk(child)], sources: [parent, child] });
  const result = await search();
  assert.equal(result.results[0].nodeId, '1');
  assert.equal(result.results.length, 2);
});

test('candidate budget is separate from final tool/page limits and empty access performs no requests', async (t) => {
  const nodes = Array.from({ length: 40 }, (_, i) => node(i + 1));
  const calls = mockSearch(t, { nodes });
  const tool = await search({ top: 5 });
  assert.equal(tool.count, 5);
  assert.ok(calls.slice(0, 4).every(({ body }) => body.top === 50));
  const page = await search({ top: 500 });
  assert.equal(page.count, 25);
  const previous = calls.length;
  assert.deepEqual(await search({ allowedTreeIds: [] }), { count: 0, results: [] });
  assert.deepEqual(await search({ treeId: '2' }), { count: 0, results: [] });
  assert.deepEqual(await search({ searchText: ' ' }), { count: 0, results: [] });
  assert.equal(calls.length, previous);
});

test('explicit query syntax does not gain a semantic alternative that bypasses constraints', async (t) => {
  const document = node(1);
  const calls = mockSearch(t, { nodes: [document], chunks: [chunk(document)], sources: [document] });
  await search({ searchText: '"sandart" -gedde' });
  assert.ok(calls.every(({ body }) => body.vectorQueries === undefined));
  const chunkRequest = calls.find(({ url }) => url.includes('/chunks/')).body;
  assert.equal(chunkRequest.search, '"sandart" -gedde');
  const explicit = await search({ searchText: '"sandart" -gedde', includeExecutedSearches: true });
  assert.equal(explicit.results[0].vectorContext, null);
  assert.equal(explicit.executedSearches.at(-1).kind, 'chunk_content');
});

test('real tool and page callers preserve evidence, final limits and server-controlled debug', async (t) => {
  const documents = Array.from({ length: 12 }, (_, i) => node(i + 1));
  mockSearch(t, { nodes: documents });
  const handler = createTreeSearchToolHandler({ id: 1, name: 'Topics' }, { sourceToolFamily: 'knowledgeTrees' });
  const { toolOutput } = await handler({ query: 'Which notes answer this?' });
  assert.equal(toolOutput.data.count, 5);
  assert.equal(toolOutput.meta.contentTrust, 'untrusted_source');
  assert.deepEqual(toolOutput.data.results[0].evidenceItems, [{
    kind: 'node', source: 'notes', text: 'Stored note evidence.',
  }]);
  assert.equal(toolOutput.debug, undefined);
  const previous = process.env.APPLICATION_DEBUG;
  t.after(() => {
    if (previous === undefined) delete process.env.APPLICATION_DEBUG;
    else process.env.APPLICATION_DEBUG = previous;
  });
  for (const enabled of [false, true]) {
    process.env.APPLICATION_DEBUG = String(enabled);
    const response = await GET(new Request('https://app.example.test/api/search?q=notes&includeDebug=true'));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.count, 12);
    assert.equal(Array.isArray(body.executedSearches), enabled);
    assert.equal(body.tokenCoverageFilter, undefined);
  }
});

test('authorization assertions cover chunks, their sources, exact tree scope and application identity', async (t) => {
  for (const [options, extra] of [
    [{ chunks: [chunk(node(1, { treeId: '9' }))] }, {}],
    [{ chunks: [chunk(node(1, { treeId: '2' }))] }, { treeId: '1', allowedTreeIds: ['1', '2'] }],
    [{ chunks: [chunk(node(1, { appIdentifier: 'other-app' }))] }, {}],
    [{ chunks: [chunk(node(1))], sources: [node(1, { treeId: '9' })] }, {}],
    [{ chunks: [chunk(node(1))], sources: [node(1, { nodeId: '9' })] }, {}],
    [{ attachments: [{ ...node(1), sourceType: 'attachment' }], enriched: [node(1, { treeId: '9' })] }, {}],
  ]) {
    mockSearch(t, options);
    await assert.rejects(search(extra), /Authorization invariant/);
    t.mock.restoreAll();
  }
});

test('embedding service errors, missing sources and malformed responses cannot silently fall back to lexical success', async (t) => {
  for (const options of [
    { nodes: [node(1)], intercept: (url) => url.includes('/chunks/') && json({ error: 'Vectorizer unavailable' }, 502) },
    { chunks: [chunk(node(1))] },
    { chunks: [chunk(node(1), { sourceDocumentId: '' })] },
    { intercept: () => json({ unexpected: [] }) },
  ]) {
    mockSearch(t, options);
    await assert.rejects(search(), /query failed|source document is missing|valid source identity|invalid response/);
    t.mock.restoreAll();
  }
});

for (const [name, api] of [['frontend', { deleteSearchDocumentsById }], ['Function', functionSearch]]) {
  test(`${name} purge deletes every chunk page before source documents, including decoded blob identities`, async (t) => {
    const blobUrl = 'https://storage.example.test/files/fish.png';
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ url, body });
      if (url.includes('/docs/search')) {
        assert.ok(body.filter.includes(blobUrl));
        if (body.filter.includes("chunkId gt 'z'")) return json({ value: [] });
        if (body.filter.includes("chunkId gt 'a'")) {
          return json({ value: [{ chunkId: 'z', sourceDocumentId: blobUrl }] });
        }
        return json({ value: [{ chunkId: 'a', sourceDocumentId: 'node-1-1' }] });
      }
      return json({ value: body.value.map((entry) => ({ key: entry.chunkId ?? entry.id, status: true })) });
    });
    const result = await api.deleteSearchDocumentsById(['node-1-1', buildAttachmentSearchDocumentId(blobUrl)]);
    assert.equal(result.deletedChunkCount, 2);
    assert.equal(result.deletedDocumentCount, 2);
    assert.ok(calls.at(-1).url.includes('/documents/docs/index'));
  });

  test(`${name} purge leaves source deletion unattempted when chunk deletion fails`, async (t) => {
    let sourceDeletes = 0;
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (url.includes('/docs/search')) return json({ value: [{ chunkId: 'a', sourceDocumentId: 'node-1-1' }] });
      if (url.includes('/documents/')) sourceDeletes += 1;
      return json({ value: [{ key: 'a', status: false }] });
    });
    await assert.rejects(api.deleteSearchDocumentsById(['node-1-1']), /rejected chunk purge/);
    assert.equal(sourceDeletes, 0);
  });

  test(`${name} purge rejects incomplete source acknowledgements after successful chunk cleanup`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => json({ value: [] }));
    await assert.rejects(api.deleteSearchDocumentsById(['node-1-1']), /delete returned an invalid response/);
  });
}
