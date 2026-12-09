# Reusable Text-Grouping Procedure

Use this workflow to organize a collection of short texts into thematic groups. Adapt the file format and field names to the source; do not change text content while grouping.

## 1. Inspect the source

- Identify the text records, the group field, and how an ungrouped record is represented.
- Read the existing group IDs and, if available, consult the group catalog as an index to likely topics.
- Validate a possible match against actual texts in the group; catalog summaries are not a substitute for reading them.
- Keep the original file order, text, dates, spelling, punctuation, and other fields unchanged.
- In bilingual records, preserve `text` for existing consumers and store only the other language in `translations` (for example, an English original has `translations.danish`); keep that value `null` until the translation is completed, and do not replace or paraphrase the original text.

## 2. Work bottom-up

- Start at the end of the source and find the first ungrouped text while moving upward.
- Consider the text's meaning and purpose, not just shared keywords.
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

Do this after the broad thematic group is established. Similarity clusters are optional subgroups within a broad group; they express textual similarity, not chapter structure or a finished narrative.

1. Read all texts in the broad group and identify those that share a close meaning, purpose, or repeated idea. Also treat directly related contrasts as similar: the same relationship or principle expressed in opposite or inverted directions can belong together. Compare meaning, not just keywords.
2. Assign strongly related texts to provisional similarity clusters. Keep unrelated or borderline texts out rather than forcing a match. Do not change their broad `groupId`.
3. Before fixing cluster boundaries, compare each text against the rest of the group, including texts in other provisional clusters. Look for a shared cause-and-effect pattern, consequence, or cycle even when the wording, subject, or scale differs. If closely related texts are split across clusters, merge or adjust the clusters when the underlying meaning warrants it.
4. First arrange the clusters so that similar, repeated, or directly contrasting/inverted meanings are adjacent. Keep each cluster's texts together; do not interleave unrelated texts.
5. Only after cluster membership and cluster adjacency are settled, decide the order within each cluster. Compare the texts inside each cluster and keep repetitions, close variations, and meaningfully opposed or inverted formulations next to each other. For example, in `growth-through-trials`, the texts about forgetting God's goodness after restoration and taking gains for granted after overcoming an obstacle are in the same cluster and should be adjacent in its internal order.
6. Treat both ordering levels as provisional. Do not prioritize narrative flow or smooth transitions in this pass; transition smoothing can be done later.

Store cluster definitions on the broad group, including an ID, title, summary, text count, and cluster `order`. On each clustered text, store its `similarityClusterId` and `orderWithinCluster`. Use IDs scoped to the broad group and positive, unique integer orders. Leave texts unclustered when no meaningful similarity cluster applies.

Keep the source array order unchanged. When rendering the ordered text, sort clusters by their `order`, then their texts by `orderWithinCluster`.

## 8. Verify clusters and ordering

After each clustering or ordering pass:

- Parse the source and outline files.
- Verify each clustered text belongs to the intended broad group and references an existing cluster.
- Confirm each cluster's text count matches its assigned records, and each ordering value is unique and complete within its scope.
- Render the group using cluster order followed by text order. Check whether cross-cluster parallels should change cluster membership; within each cluster, inspect that related, repeated, and meaningfully opposed/inverted texts are adjacent and that no unrelated texts are interleaved.
- Confirm source record count, original array order, and text content are unchanged.

## 9. Report

Summarize the assignments or group changes, report the remaining ungrouped count, and provide group counts when requested. Link the edited source file.
