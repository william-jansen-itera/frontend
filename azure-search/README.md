# Azure AI Search Artifacts

These files capture the current Azure AI Search setup for the tree content search prototype.

## Temporary chat uploads

`chat-upload-index.json`, `chat-upload-datasource.json`, `chat-upload-skillset.json`, and `chat-upload-indexer.json` describe an isolated, on-demand OCR and image-caption index for staged chat files. They are not deployed by this repository. Apply `frontend/azure-sql/chat-uploads.sql` separately before enabling uploads; for an existing table, rerun it to add the nullable `caption` column. The frontend stages one file, passes its ID to the `process_upload` agent tool, and polls the owner-scoped status endpoint for a temporary placement note and caption. The Function worker saves both in the same upload row before deleting the Search document. The browser includes `{ note, caption }` in the existing automated ready-for-preview message sent to the agent; this does not preview, approve, or save tree content. Publish the updated agent tool configuration before enabling this feature.

Provision a private `chat-uploads` container in a **separate** staging storage account; disable blob soft delete and versioning on that account without changing the existing attachment account. Set `CHAT_UPLOAD_STORAGE_CONNECTION_STRING` on both the frontend and Function App for the `chat-upload-jobs` queue; blob access may alternatively use `CHAT_UPLOAD_STORAGE_ACCOUNT_URL`. Set `CHAT_UPLOAD_CONTAINER_NAME=chat-uploads` on both apps. Keep `AzureWebJobsStorage` and `AZURE_STORAGE_CONNECTION_STRING` on the existing tree/host storage account. Configure `CHAT_UPLOAD_SEARCH_INDEX_NAME=chat-upload-index`, `CHAT_UPLOAD_SEARCH_INDEXER_NAME=chat-upload-indexer`, and the existing `AZURE_SEARCH_ENDPOINT`/`AZURE_SEARCH_ADMIN_KEY` on the Function App. Replace the placeholder Search data-source credential with the staging account connection string or its managed-identity resource ID, and the skillset placeholders with a permitted Foundry enrichment resource and the existing custom-skill-processor Function key. Apply the SQL migration first, then deploy the index schema, datasource, skillset, and indexer before the updated Function worker and frontend; do not schedule the indexer. The skillset generates raw captions and confidence scores, then filters captions using the same custom skill and threshold as the tree index; only filtered captions appear in the browser's completion message. A one-day Blob lifecycle deletion rule is only a fallback for orphaned files, not a 24-hour deletion guarantee. The dedicated `chatUploadCleanup` timer runs daily at midnight UTC and deletes uploads that have expired; the existing tree purge is unchanged.

Private trees named `personal cache` are not indexed: the SQL search view excludes their nodes, and blob attachments are marked for the blob indexer to skip.

Files:
- `tree-content-index.json`: shared index schema for SQL node records and blob attachment records.
- `tree-content-chunks.json`: hybrid lexical/vector index of projected chunks with source identity and access-filter fields.
- `tree-sql-embedding-skillset.json`: SQL note/context chunking and embedding generation.
- `tree-sql-datasource.json`: Azure SQL data source pointing at `dbo.vw_tree_search_nodes`.
- `tree-sql-indexer.json`: SQL indexer that writes node documents into the shared index.
- `tree-blob-datasource.json`: blob container data source for node attachments.
- `tree-blob-indexer.json`: blob indexer that writes attachment documents into the shared index.
- `tree-image-enrichment-skillset.json`: OCR, filtered image descriptions and attachment chunk embeddings.

## Hybrid search clean rebuild

The tree pipelines use one multilingual **text-embedding-3-large** deployment at **3,072 dimensions** for Danish and English. Both indexers retain complete source documents in `tree-content-index` and project search chunks into `tree-content-chunks`. Chunking uses 2,000-character pages with 500-character overlap and no maximum-page truncation. SQL text includes notes, title and breadcrumb context; attachment text includes extracted content, OCR, filtered captions and filename. Raw unfiltered captions do not feed embeddings.

Separate source and chunk indexes are intentional: the app hydrates complete original notes and source-labeled attachment evidence after finding chunks. Chunk text and generated summaries never replace that evidence. The source index schema remains the document lookup contract, not a backward-compatible search mode.

### Configuration and recreation order

Use the Search REST API `2024-07-01` or a newer stable version supporting integrated vectorization/index projections, or the portal JSON editors. Confirm the embedding model is available in your chosen Azure region and fits its deployment quota. Confirm your Basic service's actual vector-index quota before population; existing Basic services can have different quotas.

1. Deploy `text-embedding-3-large` on an Azure OpenAI resource. In `tree-content-chunks.json` and both tree skillsets, replace `<azure-openai-endpoint>`, `<embedding-deployment-name>` and `<embedding-api-key>` with the same resource/deployment credentials. Use the resource endpoint, not a Foundry project URL. Keep resolved credentials out of Git. Model name and dimensions must remain consistent across the embedding skills and query vectorizer. Existing OCR/caption/custom-skill placeholders still require their existing configuration.
2. Stop/delete **only** the affected `tree-sql-indexer` and `tree-blob-indexer`, then recreate the two tree indexes from their definitions. Recreate/update their two skillsets and datasource definitions as needed. Do not delete the SQL database, source blobs, temporary `chat-upload-*` resources or unrelated Search resources. A brief development search outage is expected; no alias switching or old-schema support is provided.
3. Create both indexes **before** either skillset, since projections reference the chunk index. Apply the datasource definitions, then both skillsets, then recreate the SQL/blob indexers. Set projection targets and app index settings consistently if you rename resources.
4. Indexer creation can immediately begin billable processing; treat creation/run as the start of full initial embedding generation. Wait for successful completion of both indexers and inspect errors/warnings and both indexes before enabling normal search. `maxFailedItems` and `maxFailedItemsPerBatch` are zero so failed embedding records cannot silently count as a successful population.
5. Set `AZURE_SEARCH_INDEX_NAME=tree-content-index` and **`AZURE_SEARCH_CHUNK_INDEX_NAME=tree-content-chunks`** on the frontend and purge Function App, alongside their existing Search endpoint/keys. Deploy the updated purge Function and frontend together. No embedding credential is needed in the frontend: the Search vectorizer generates query embeddings.
6. Publish the updated retrieval instructions using the usual agent publication workflow. Test Danish/English queries in both language directions, exact names/numbers, attachments, access scoping and relevance before using the feature normally.

This repository contains definitions, not an automatic cloud deployment. Do not edit committed JSON with real credentials. Changing models or dimensions requires rebuilding embeddings; there is no compatibility/migration path.

### Incremental indexing, deletion and costs

- Both existing indexers keep their daily schedules and on-demand Run commands. SQL uses the `updatedAt` high-water mark from the search view; Blob indexing uses storage change detection. Apply the current SQL search view so note, path and relevant metadata changes advance the watermark.
- New/changed records pass through chunking and embedding generation on the next run. Unchanged records normally do not. Metadata-only changes can still cause reprocessing; do not assume chunk-level embedding caching or zero model cost for such updates.
- SQL soft-delete markers and native Blob soft-delete detection propagate to projections. Shortening a document removes obsolete projected chunks. Keep Blob soft-delete retention long enough for an indexer to observe deletion.
- Manual purge deletes all matching chunks before deleting source-index documents and SQL source rows. It fails explicitly if chunk cleanup fails. Chunk keys are service-generated; purge matches the explicit original `sourceDocumentId`, never a guessed projected-key format.
- Initial population, resets and model/skillset changes can cause broad regeneration. Ordinary source changes need Run, not Reset. On Basic, search/indexer execution is within provisioned capacity, while embeddings and existing billable OCR/image enrichment incur separate provider charges. Vector storage can require more search capacity later.

### Query behavior and local verification

The shared search layer runs ordinary keyword node/attachment searches, the existing filename query, and one vector-only chunk query in parallel, each with a 50-candidate budget. The chunk request supplies a `kind: text` vector query without `search`; it does not first fuse keyword and vector ranks in Azure. Tree/application filters are applied with `vectorFilterMode: preFilter` before vector candidate selection. Retrieved sources and node enrichment are checked against the authorized scope again.

The app deduplicates chunks per source, hydrates original source documents, and combines result-list **positions** once with weighted reciprocal rank fusion: `weight / (60 + rank)`, with vector weight **2** and each keyword/filename list weight **1**. Multiple chunks from one source do not multiply its rank contribution; its highest-ranked chunk supplies the vector context. Vector weight 2 is an initial relevance setting, not a guarantee of higher placement for every vector candidate. Groups retain the final tool/page limits (5/25); weak descendants do not erase stronger ancestors. There is no exact-token post-filter or universal semantic-score cutoff: similarity is a candidate signal, not proof of an answer. Missing source documents or vectorizer failures surface as errors, not successful lexical-only fallbacks.

Quoted/operator/wildcard queries keep lexical chunk search and omit the vector alternative so semantic similarity cannot bypass explicit lexical constraints; the existing filename query retains its prior behavior. Debug output records empty as well as successful query executions and their rank weights (`vector_chunks` or `chunk_content` for the chunk branch), without exposing embeddings or vectorizer credentials. Normal agent output remains curated, source-labeled, untrusted evidence.

The Search page keeps Azure's keyword-highlight preview and separately displays the matched chunk as **Vector context** for its owning node or attachment. A context passage already fully shown in the keyword preview is not repeated. Context can include notes, title/path, or extracted attachment evidence; it does not identify which field caused vector similarity. Blue marks show case-insensitive substring matches for each whitespace-separated query term, distinct from Azure's keyword highlights. They are safely rendered text, never an inclusion filter or ranking signal. Context with no matching query terms is still displayed. Full original source evidence remains available independently; chunks do not replace agent evidence.

Run focused local checks from `frontend`:

```powershell
node --test src\server\utils\azureSearch.test.mjs src\app\search\vectorContext.test.mjs azure-search\hybrid-indexing.test.mjs src\server\utils\agentOrchestration\agents\knowledgeTrees\treeAgentCatalog.test.mjs
```

These are mocked HTTP and definition-contract checks, not a live Azure relevance evaluation. After approved provisioning, compare representative same-language/cross-language results and latency against the previous lexical baseline, verify model usage, and test note edits, plain files, image-only files, shortened documents, soft deletion and purge. Do not claim unchanged crawls avoid embedding calls without checking actual indexer/model usage.

Custom skill notes:
- The image-enrichment skillset now expects a deployed Azure Function custom skill endpoint for confidence-based qualification.
- Replace `<custom-skill-function-uri>` in `tree-image-enrichment-skillset.json` with the full HTTPS function invoke URL before updating the skillset in Azure.
- The custom skill writes filtered descriptions into `imageDescriptionFiltered`, while `imageDescription` and `imageDescriptionConfidence` remain available for debugging.

Before using these in the portal or REST:
- Replace placeholder values such as `<search-index-name>`, `<storage-account>`, `<container-name>`, `<your-server>`, `<your-database>`, `<your-user>`, and `<your-password>`.
- The SQL data source uses a high-water-mark change detection policy on `updatedAt`, so the source view must keep that value advancing whenever a searchable node row changes.
- Keep custom blob metadata source field names lowercase in the blob indexer: `sourcetype`, `treeid`, `nodeid`, `blobname`, `applicationidentifier`.
- Initial hybrid setup uses the clean rebuild above. Reset/Run only when deliberately reprocessing after pipeline changes; ordinary note/file changes use incremental Run.

VS Code Azure MCP access: The dev Search service `mds-ai-search-dev-wj` is in subscription `03a40ea8-84cc-4182-85a2-a8d0c61ceb76`, tenant `a18232f7-c6f8-48da-b8e1-838c7fac8ab1`. To check the tenant for another subscription, open that subscription in the Azure portal and read its **Tenant ID** on the Overview or Properties page. In VS Code, run **Preferences: Open User Settings (JSON)** from the Command Palette and add `"@azure.argTenant": "a18232f7-c6f8-48da-b8e1-838c7fac8ab1"` inside the existing JSON object (with a comma if needed). Fully restart VS Code and the Azure MCP server. The tenant setting does not select a subscription; select the dev subscription separately if it is not the default. Do not run `Powershell/Delete-ChatUploadSearchDocument.ps1` to test access: it deletes a document.

Current design notes:
- Deep links are computed in the app from `treeId` and `nodeId`.
- SQL and blob records live in the same index but use different document keys.
- The SQL search view excludes private trees named `personal cache`. New attachments in those trees carry the `AzureSearch_Skip=true` blob metadata marker, so the blob indexer skips them too.
- To roll this out to an existing index, deploy the SQL view and application change, then find the affected tree IDs in `dbo.tree_instance` using `is_private = 1` and a trimmed, case-insensitive `display_name = 'personal cache'`. For each ID, query the search index with a `treeId` filter, collect document `id` values, and delete those documents using the Search Documents delete action. Filtering the SQL view or marking blobs to skip does not delete documents already in the index. Recheck those tree IDs after both indexers run.
- Attachment documents can now project OCR text and image descriptions into dedicated search fields.
- Searchable image-description matches should come from `imageDescriptionFiltered`, not the raw caption field.
- Vector fields live in the chunk index. Paid semantic ranking is intentionally not enabled.
