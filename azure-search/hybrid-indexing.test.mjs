import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));

test('both indexers project authorized source identities and compatible embeddings into the same chunk index', async () => {
  const [documents, chunks, sqlIndexer, blobIndexer, sqlSkillset, blobSkillset] = await Promise.all([
    'tree-content-index.json', 'tree-content-chunks.json', 'tree-sql-indexer.json',
    'tree-blob-indexer.json', 'tree-sql-embedding-skillset.json', 'tree-image-enrichment-skillset.json',
  ].map(read));
  const vectorField = chunks.fields.find(({ vectorSearchProfile }) => vectorSearchProfile);
  const profile = chunks.vectorSearch.profiles.find(({ name }) => name === vectorField.vectorSearchProfile);
  const vectorizer = chunks.vectorSearch.vectorizers.find(({ name }) => name === profile.vectorizer);
  assert.ok(chunks.vectorSearch.algorithms.some(({ name }) => name === profile.algorithm));
  assert.equal(vectorField.retrievable, false);
  for (const [indexer, skillset] of [[sqlIndexer, sqlSkillset], [blobIndexer, blobSkillset]]) {
    assert.equal(indexer.targetIndexName, documents.name);
    assert.equal(indexer.skillsetName, skillset.name);
    assert.equal(indexer.parameters.maxFailedItems, 0);
    const selector = skillset.indexProjections.selectors[0];
    assert.equal(selector.targetIndexName, chunks.name);
    assert.equal(skillset.indexProjections.parameters.projectionMode, 'includeIndexingParentDocuments');
    const parentKey = chunks.fields.find(({ name }) => name === selector.parentKeyFieldName);
    assert.equal(parentKey.filterable, true);
    assert.notEqual(parentKey.key, true);
    assert.ok(!selector.mappings.some(({ name }) => name === parentKey.name || name === 'chunkId'));
    for (const field of ['treeId', 'nodeId', 'appIdentifier', 'sourceType', 'sourceDocumentId', 'content', 'embedding']) {
      assert.ok(selector.mappings.some(({ name }) => name === field), `${skillset.name}: ${field}`);
      assert.ok(chunks.fields.some(({ name }) => name === field));
    }
    const embedding = skillset.skills.find((skill) => skill['@odata.type'].endsWith('AzureOpenAIEmbeddingSkill'));
    assert.equal(embedding.dimensions, vectorField.dimensions);
    assert.equal(embedding.modelName, vectorizer.azureOpenAIParameters.modelName);
    assert.equal(embedding.deploymentId, vectorizer.azureOpenAIParameters.deploymentId);
    assert.equal(embedding.resourceUri, vectorizer.azureOpenAIParameters.resourceUri);
    assert.equal(embedding.context, selector.sourceContext);
    const split = skillset.skills.find((skill) => skill['@odata.type'].endsWith('SplitSkill'));
    assert.ok(split.pageOverlapLength > 0 && split.pageOverlapLength < split.maximumPageLength);
    assert.equal(`${split.context}/${split.outputs[0].targetName}/*`, embedding.inputs[0].source);
    assert.equal(selector.mappings.find(({ name }) => name === 'embedding').source,
      `${embedding.context}/${embedding.outputs[0].targetName}`);
  }
  assert.equal(sqlSkillset.indexProjections.selectors[0].mappings.find(({ name }) => name === 'sourceDocumentId').source,
    '/document/id');
  assert.equal(blobSkillset.indexProjections.selectors[0].mappings.find(({ name }) => name === 'sourceDocumentId').source,
    '/document/metadata_storage_path');
  const merge = blobSkillset.skills.find(({ name }) => name === 'merge-filtered-captions');
  assert.ok(merge.inputs.some(({ source }) => source.includes('/filteredDescriptions/')));
});

test('incremental source policies retain SQL high-water tracking and node/blob deletion detection', async () => {
  const [sql, blob] = await Promise.all(['tree-sql-datasource.json', 'tree-blob-datasource.json'].map(read));
  assert.equal(sql.dataChangeDetectionPolicy.highWaterMarkColumnName, 'updatedAt');
  assert.equal(sql.dataDeletionDetectionPolicy.softDeleteColumnName, 'isDeletedMarker');
  assert.match(blob.dataDeletionDetectionPolicy['@odata.type'], /NativeBlobSoftDelete/);
});
