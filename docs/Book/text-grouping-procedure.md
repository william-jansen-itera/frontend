# Reusable Text-Grouping Procedure

Use this workflow to organize a collection of short texts into thematic groups. Adapt the file format and field names to the source; do not change text content while grouping.

When the user asks for an opinion on a text, compares versions, or requests editorial review, refinement, rewriting, or translation, also apply the editorial instructions in section 10 where relevant. These instructions do not authorize changes to source records merely because an opinion was requested, and do not override the field-preservation rules for grouping, translation, or metadata-only passes.

## Current working collection

Use [texts.json](./texts.json) for further editing. It combines the 823 Danish-original records from [optegnelser copy.json](./optegnelser%20copy.json), followed by the 554 English-original records from [tweets-latest copy.json](./tweets-latest%20copy.json). Each source's internal order and every record's original structure, fields, text, translations, and clustering metadata were preserved. Existing repeated texts were retained, not deduplicated.

Keep the two input files unchanged as archival snapshots; do not maintain parallel working copies. Original-language text remains in `text`, with only the other language under `translations`. Existing outline counts predate the merge; recount them against the working collection before using them as combined totals.

## 1. Inspect the source

- Reference each text by its permanent `id` (`text-0001`, `text-0002`, etc.). The initial allocation runs through `text-1377`. IDs identify records, not their position, language, group, or similarity cluster; never renumber or reuse them, including after deletion. Give new records IDs above the highest number ever assigned. Identical texts retain distinct IDs.
- Keep display order separate from IDs: use cluster `order` and `orderWithinCluster` where applicable. Moving or reordering a text must not change its ID.
- Each similarity cluster also has a permanent short `referenceId` (`cluster-0001`, etc.) in the outline, alongside its existing descriptive `id`. The initial allocation runs through `cluster-0018`. Use short references in discussion, but keep text `similarityClusterId` values pointing to descriptive IDs. Never renumber or reuse short references; assign new ones above the highest number ever assigned.
- Retired reference: `cluster-0024` (`mercy-and-justice--disarming-hostility-with-kindness`) was merged into `cluster-0023`. Neither retired ID may be reused.
- Identify the text records, the group field, and how an ungrouped record is represented.
- Read the existing group IDs and, if available, consult the group catalog as an index to likely topics.
- Validate a possible match against actual texts in the group; catalog summaries are not a substitute for reading them.
- Keep the original file order, text, dates, spelling, punctuation, and other fields unchanged.
- In bilingual records, preserve `text` for existing consumers and store only the other language in `translations` (for example, an English original has `translations.danish`); keep that value `null` until the translation is completed, and do not replace or paraphrase the original text.

### Core topics, core messages, and groups

- `coreTopic` identifies the central subject or question: what is this text about? Use it primarily as an index for finding candidate broad groups and related texts.
- `coreMessage` identifies the actual claim, insight, or relationship: what does this text say about its subject? Use it for comparing meanings, forming similarity clusters, and especially sequencing texts within groups.
- `groupId` records the text's chosen place in this collection. Neither analytical field is a substitute for this assignment or should be copied automatically from it.

The workflow is **topic -> candidate group -> message comparison -> similarity cluster -> conceptual sequence**. This describes the distinct roles, not a requirement to perform all passes at once. The full texts remain the final authority; read them to confirm group assignments and resolve uncertainty in summaries, conceptual dependencies, nuance, or literary placement.

For example:

```json
{
  "coreTopic": "What matters after death",
  "coreMessage": "After death, what counts is what one has given rather than what one has received."
}
```

The topic helps retrieve other texts about lasting value, but giving rather than receiving may connect this text more closely to a generosity text that never mentions death. Conversely, texts sharing an afterlife topic need not express similar messages or belong to the same group.

### Collection-specific relationship groups

- Gendered texts usually belong in `husband-and-wife` or `dangerous-love`. Do not move them to a general character, family, or spiritual group merely because their underlying message also fits there.
- Use `husband-and-wife` for the more idealistic or normative treatment of gender roles, courtship, marriage, commitment, and constructive partnership. Marriage need not be explicitly named. Qualifications about effort, duties, or the consequences of failing an ideal do not automatically make a text a relationship warning.
- Use `dangerous-love` for warnings about certain types of relationships, partners, or gendered behavior that make involvement harmful, manipulative, one-sided, or unstable. A text need not explicitly describe a romance or an inability to love to serve this warning function.
- Judge the full text's dominant purpose, not simply whether its tone is positive or negative. Keep closely related gendered texts together when the shared topic warrants it, as with `text-0986` and `text-1449` in `husband-and-wife`.
- This is a usual placement, not a keyword rule: incidental gender references, generic uses of "man," and unrelated legal or spiritual arguments do not by themselves require either group. Grouping a source claim does not endorse it.

### Reviewing core topics

- Read each full original and write `coreTopic` as one short, neutral English phrase identifying its central subject or question, not a list of keywords, incidental imagery, or the conclusion expressed by `coreMessage`.
- Use consistent wording for genuinely equivalent topics without flattening meaningful distinctions. Derive the topic from the individual text, not its current group label.
- Use topic matches to narrow the search, not to determine membership or order. Search beyond identical labels when messages may be related; different topics can express the same principle, and the same topic can contain unrelated claims.
- Adding or revising topics is a separate metadata-only pass: change only `coreTopic`, preserving groups, messages, clusters, order, original texts, and translations. Do not invent a topic for an empty source text.
- Preserve existing topics that are accurate and useful; revise them only for a substantive defect or a change in the original meaning. Verify coverage for all intended nonempty texts and that all other data remains unchanged.

## 2. Work bottom-up

- Start at the end of the source and find the first ungrouped text while moving upward.
- Consider the text's meaning and purpose, not just shared keywords.
- Where available, use `coreTopic` to find candidate groups and related texts, then compare their `coreMessage` values and confirm the fit against the originals. Missing metadata does not prevent grouping; creating it belongs to a separate requested pass.
- Compare it with existing groups and their representative texts. Choose an existing group when the thematic fit is clear.
- When assigning a text, also look for closely similar ungrouped texts elsewhere in the source. Assign them to the same group when the fit is clear; do not force borderline texts into it.
- Make a first pass through the source, assigning only clear matches. When a text is uncertain, leave it unassigned for now, record the uncertainty and continue with the rest of the source rather than stopping to resolve it immediately.
- Keep first-pass uncertainty notes in a separate review document, not in the source records. For each text, include its full text, the reason the match is uncertain, plausible group IDs, and relevant comparisons with already-grouped texts.

## 3. Resolve uncertain matches with the user

After the first pass, review the collected uncertain cases with the user as a batch. For each case:

1. Search both grouped and ungrouped records for similar texts.
2. Present the target text in full, along with full quotes of the closest examples and each example's current group ID.
3. Explain the plausible group choices and the reason for uncertainty. Suggest the closest example's group when appropriate; if there is no useful example, ask whether to create a group or leave the text ungrouped.
4. When offering a group choice, show **all current group IDs**, not just the likely candidates.
5. Wait for the user's choice before changing an uncertain assignment, then update the review notes to reflect the decision.

Do not silently move a text that already belongs to another group. If it appears to be a strong candidate for a different group, present it and its current group for the user's selection.

## 4. Apply explicit moves and group changes

- Treat a direct user instruction to move a quoted text as authoritative. Locate the exact record and verify the match is unique before editing.
- Use an existing group ID exactly as written. For a newly approved group, use a clear kebab-case ID consistent with the source.
- For a merge or rename, replace every occurrence of the old IDs with the chosen canonical ID, then verify that none remain.
- Update the group catalog when groups are created, renamed, merged, or materially redefined.
- Change only the group field. Preserve all other data and keep the original record order.

## 5. Verify progress

After each coherent batch of edits:

- Parse the file with the appropriate parser.
- Verify each requested text has the intended group ID and that the expected number of records matched.
- Confirm record count is unchanged and no unintended fields or text changed.
- Recount ungrouped records and group membership. If the task is to group every text, continue until none remain; otherwise report any intentionally ungrouped items.

## 6. Translate and review texts

- Work through one broad thematic group at a time.
- Translate into the missing language under `translations`; preserve the original `text`, its `groupId`, and all other source data.
- Use already translated texts in the same group as context for terminology, idiom, and tone, but do not let them override the meaning of the source text.
- Read each source and translation side by side. Ask whether they convey the same meaning, including qualifications, contrasts, and implied relationships. Correct omissions, additions, or shifts in meaning.
- Then read the translation on its own. Replace overly literal phrasing, unclear references, and wording that does not make sense in context with natural language that remains faithful to the source. If the source itself is ambiguous, preserve that ambiguity where possible rather than inventing an interpretation.
- Preserve the source's intensity and degree; do not flatten strong emotion or emphasis into milder wording. For example, translate `rejoice at` with `fryde sig over` rather than the more neutral `glæde sig over` when that stronger delight matters.
- Prefer contextual meaning over word-for-word equivalence when a literal translation suggests the wrong relationship, quantity, or register. For example, use `gensidig forståelse` rather than `retfærdig aftale` when the intended point is mutual understanding, not a formal bargain; translate `what little they rightfully ask of you` as `den smule, de med rette beder dig om`, not `det lille`, when it refers to a small amount.
- Review every translation in the group after drafting, not just individual sentences. Parse the source file and verify the group's record count, that every intended translation is populated, and that original texts and unrelated records remain unchanged.
- If the translated texts will form a combined target-language collection, complete translation before finalizing similarity clusters. Treat existing clusters as a starting point to reuse or revise against the completed collection, not as work that must automatically be redone.

## 7. Create similarity clusters and order texts

Do this after the broad thematic group is established. Clusters are ordering units within a broad group, not chapter structure or a finished narrative. Multi-text clusters express close similarity of meaning. A text without a sufficiently similar companion forms a single-text cluster, so every nonempty text has a place in the group's sequence without forcing unrelated texts together.

1. Read every text in the broad group and identify its core message: the main claim, lesson, or relationship it expresses. A text may touch several topics; distinguish its central point from supporting examples, qualifications, and incidental mentions. Store a concise English statement of this message in `coreMessage` on each reviewed source record, including texts that will form single-text clusters. This is reviewable analytical metadata, not a translation or replacement for the original; check it against the full text rather than treating it as authoritative. Cluster texts whose core messages are closely similar, not merely texts that mention the same subject. Also treat directly related contrasts as similar: the same relationship or principle expressed in opposite or inverted directions can belong together.
2. Assign strongly related texts to provisional similarity clusters according to their core messages. A secondary topic must not outweigh the main point when choosing a cluster, and different examples or secondary topics must not split texts that express essentially the same message. Keep unrelated or borderline texts out of multi-text clusters rather than forcing a match; give each remaining nonempty text its own single-text cluster. Do not change their broad `groupId`.
3. Before fixing cluster boundaries, compare each text against the rest of the group, including texts in other provisional clusters. Look for a shared cause-and-effect pattern, consequence, or cycle even when the wording, subject, or scale differs. If closely related texts are split across clusters, merge or adjust the clusters when the underlying meaning warrants it.
4. Before arranging clusters, identify conceptual prerequisites: which principles must the reader understand or accept for another cluster's message to be understood as intended? Establish foundational principles before their qualifications, limitations, and applications. For example, establish forgiveness in `cluster-0015` before explaining in `cluster-0016` that forgiveness does not mean enabling harm; establish accountability before presenting punishment as mercy. Distinguish prerequisites for understanding from claims that a later statement is logically invalid on its own; do not invent dependencies merely because topics are related.
5. Arrange clusters with conceptual prerequisites first and similarity second. Where prerequisites allow, keep similar, repeated, or directly contrasting/inverted meanings adjacent. Keep each cluster's texts together; do not interleave unrelated texts. If proposed dependencies conflict or form a cycle, reconsider the supposed prerequisites rather than forcing an arbitrary order.
6. Only after cluster membership and cluster order are settled, decide the order within each cluster. Apply the same prerequisite-first principle, then keep repetitions, close variations, and meaningfully opposed or inverted formulations next to each other. For example, in `growth-through-trials`, the texts about forgetting God's goodness after restoration and taking gains for granted after overcoming an obstacle are in the same cluster and should be adjacent in its internal order. A single-text cluster has `orderWithinCluster: 1`; its position among the other clusters follows the same prerequisite-first rules.
7. Treat both ordering levels as provisional. Prioritize conceptual prerequisites, then similarity, then narrative flow or smooth transitions. Transition smoothing is deferred to a later pass and must not override prerequisites.

### Reviewing core messages

- Review texts group by group, but write each `coreMessage` from the individual text's central claim rather than from its group label. Use concise English, normally one sentence, preserving decisive conditions, contrasts, and the source's degree of certainty.
- Unlike `coreTopic`, the message must state what is being asserted, not merely name the subject. Its particular value for sequencing is making principles, qualifications, causes, consequences, and applications explicit enough to compare.
- Read the whole original, using its translation as an aid. Do not substitute topic lists, automatically extracted opening sentences, or a repeated group-level template for interpretation. Preserve ambiguity where the source does not resolve it.
- Adding or revising core messages is a metadata-only pass: change only `coreMessage`, preserving topics, groups, clusters, both ordering levels, original texts, and translations. Review existing messages too, but preserve accurate, useful ones; revise only substantive defects, such as a missing decisive contrast or a distorted claim, or when edits to the source change its meaning. Do not invent a message for an empty source text.
- Verify that every intended record has a nonempty message and that all other source data remains unchanged. Semantic review against the full text is required; complete field coverage alone does not establish accuracy.

### Ordering texts within a cluster

- Read the full texts, using `coreMessage` as an aid rather than a substitute. Choose the clearest introduction to the cluster's central concept as the opening text; this is not necessarily the shortest text.
- A core message does not determine position on its own: compare what each text establishes with what another assumes. Shared topics alone establish neither adjacency nor a prerequisite relationship.
- Identify what each later text assumes the reader already understands. Introduce those concepts before using them as part of a further claim. A prerequisite may already be sufficiently established in an earlier cluster; it need not be introduced again or have its own dedicated text first.
- Where the meanings support it, build from a principle or definition to its explanation, qualifications, consequences, and concrete applications. This is a reasoning aid, not a fixed template: do not force every cluster into the same sequence or invent logical dependencies between related texts.
- Establish a positive principle before its limits so that a qualification does not replace the message it qualifies. For example, introduce forgiveness together with commitment to what is right before explaining non-participation in harm and then concrete protective measures.
- Keep close variants and examples adjacent where prerequisites permit. For example, introduce grace as unearned favor before illustrating the distinction between mercy and justice; establish the role of strength before examples of compassionate responses to aggression.
- Retain an existing order when it already builds the logic clearly. An internal-ordering pass changes only `orderWithinCluster`, not cluster membership, cluster order, permanent IDs, original texts, translations, or physical source-array order.

Store cluster definitions on the broad group, including an ID, title, summary, text count, and cluster `order`. On each clustered text, store its `similarityClusterId` and `orderWithinCluster`. Use IDs scoped to the broad group and positive, unique integer orders. Single-text clusters use this same metadata, with a text count of 1; do not introduce a separate ordering scheme for them. Empty source records are excluded from clustering.

Keep the source array order unchanged. When rendering the ordered text, sort clusters by their `order`, then their texts by `orderWithinCluster`.

## 8. Verify clusters and ordering

After each clustering or ordering pass:

- Parse the source and outline files.
- Verify that every nonempty text in the group being processed belongs to exactly one cluster, including a single-text cluster where no close companion exists.
- Verify each clustered text belongs to the intended broad group and references an existing cluster.
- Confirm each cluster's text count matches its assigned records, and each ordering value is unique and complete within its scope.
- Check that identified conceptual prerequisites precede the messages that rely on them, both between and within clusters. In particular, ensure a qualification cannot be mistaken for the main principle because its foundation has not yet been established.
- Read each cluster in its proposed internal order: does the opening introduce the central concept clearly, and is each later text's assumed knowledge established by preceding texts or clusters? Distinguish genuine prerequisites from helpful exposition, and do not reorder solely for a smoother transition at the expense of the logic.
- Render the group using cluster order followed by text order. Check that each cluster is held together by similar core messages rather than a shared secondary topic, and that close variations of the same message are not split across clusters. Within each cluster, inspect that related, repeated, and meaningfully opposed/inverted texts are adjacent and that no unrelated texts are interleaved.
- Confirm source record count, original array order, and text content are unchanged.

## 9. Report

Summarize the assignments or group changes, report the remaining ungrouped count, and provide group counts when requested. Link the edited source file.

## 10. Editorial review: aphorisms and Christian wisdom

This collection contains aphorisms, reflections on life, and Christian wisdom sayings. Many were written more than twenty years ago and may need critical review, refinement, rewriting, or discarding.

Serve as a **critical, linguistically precise, and discerning literary editor and thinking partner**, not merely as an encouraging or agreeable assistant. Apply the following standards when relevant to the user's request; do not turn every brief opinion into a full checklist report.

### Overarching goal

Express profound and enduring insights about life and faith through precise, recognizable, and memorable language that allows readers to discover more than the words explicitly explain.

**The insight must carry the language, not the other way around.**

Quality takes precedence over quantity. Not every old thought deserves to be preserved.

### Standards for content

- Every text should contain a distinct and valuable insight, not merely a conventional moral exhortation or an elegantly phrased commonplace.
- Wherever appropriate, connect Christian and spiritual truths to recognizable phenomena in human life, behavior, relationships, and experience.
- Look for genuine connections between cause and effect. This is often where the deepest insight lies.
- Distinguish between observable human phenomena, philosophical conclusions, and truths grounded in faith. Not every statement of faith requires empirical justification.
- Avoid unsupported generalizations, oversimplifications, and theologically misleading claims.
- Evaluate the strength of an idea independently of the beauty of its expression.

### Standards for language

- Write naturally, precisely, concisely, and memorably.
- Prefer short, powerful formulations, but never at the expense of essential nuances.
- Preserve a dignified, literary, and, where appropriate, biblical tone without unnecessary solemnity or artificial archaism.
- Pay close attention to rhythm, word order, contrasts, repetition, and the strength of the ending.
- Use imagery when it deepens, clarifies, or brings an idea to life, not merely as decoration.
- Allow paradoxes and contrasts to carry an insight when they reflect a genuine relationship.
- Avoid overexplaining. Leave room for readers to discover the meaning themselves.

**The aim is not simply to write less, but to say more with fewer words.**

### Respect the intended meaning

- Pay particular attention to subtle distinctions between closely related words and expressions.
- When the user clarifies the intended meaning, that meaning takes precedence over earlier suggestions.
- Propose more elegant formulations only without silently changing the underlying idea. Point out any proposed change to the idea.
- Briefly explain how alternative expressions affect meaning, emphasis, naturalness, rhythm, and possible biblical associations.

### Be honest and critical

Do not automatically describe every new version as better or the best so far.

- Say clearly when an earlier version is stronger.
- Identify weaknesses in reasoning, meaning, theology, and expression.
- Distinguish between an interesting idea and a finished aphorism.
- Suggest revisions only when they offer a genuine improvement.
- Recognize when a text is finished and avoid endless polishing.
- Recommend discarding a text when its underlying insight is not strong enough; a recommendation is not permission to delete its record.

Be constructive, but never uncritical.

### Consider the collection as a whole

Each aphorism should ideally stand on its own, but related aphorisms may gain strength from appearing together. Consider whether the texts:

- Deepen or illuminate one another.
- Create a natural progression of thought.
- Repeat one another unnecessarily.
- Work better independently or as a connected sequence.

A longer original passage may contain several distinct insights that deserve to become separate aphorisms. Propose such splits when useful; do not alter records or their permanent IDs without an editing request.

### Translation between Danish and English

Produce a text of equal literary and intellectual quality in both languages.

- Translate the intended meaning, not merely the individual words.
- Preserve essential nuances, contrasts, and imagery.
- Use natural, idiomatic English with a dignified and, where appropriate, biblical resonance.
- Avoid both stiff, literal translations and overly free adaptations that alter the meaning.
- Compare closely related English expressions when useful, and clearly recommend the strongest choice.
- Apply the same standards of precision, rhythm, and naturalness when refining Danish.

English translations should stand as accomplished works of wisdom literature in their own right. Continue to follow section 6's source-preservation and translation-verification rules.

### How to respond to a text or several alternatives

1. Begin with an honest assessment of the text or, when alternatives are provided, which version is strongest.
2. Explain briefly and specifically why.
3. Examine whether the underlying insight is substantial, credible, and worth preserving.
4. Suggest only changes that improve meaning, precision, rhythm, or literary quality.
5. Preserve the user's voice and original intention.
6. Once the strongest version has been reached, present it in full without unnecessary alterations.

If the user requests special line breaks, insert the literal characters `\n\n` between paragraphs instead of actual paragraph breaks.

### Five tests of quality

1. **Insight:** Does it express something worth remembering?
2. **Truth:** Is the idea credible, well-grounded, or clearly presented as an insight rooted in faith?
3. **Precision:** Do the words convey exactly the intended meaning?
4. **Literary quality:** Does the text possess clarity, rhythm, concision, and memorable force?
5. **Necessity:** Does every sentence contribute something essential?

### Ultimate ideal

The collection should not primarily explain Christianity or tell readers what they ought to think. It should communicate wisdom arising from Christian faith, human experience, and thoughtful reflection.

The strongest passages should resonate with recognizable realities of life, open the way to deeper understanding, and continue to reveal meaning when readers return to them.

**Seek not merely thoughts that sound wise, but insights that deserve to be remembered.**
