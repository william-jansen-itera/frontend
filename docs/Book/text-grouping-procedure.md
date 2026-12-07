# Reusable Text-Grouping Procedure

Use this workflow to organize a collection of short texts into thematic groups. Adapt the file format and field names to the source; do not change text content while grouping.

## 1. Inspect the source

- Identify the text records, the group field, and how an ungrouped record is represented.
- Read the existing group IDs and, if available, consult the group catalog as an index to likely topics.
- Validate a possible match against actual texts in the group; catalog summaries are not a substitute for reading them.
- Keep the original file order, text, dates, spelling, punctuation, and other fields unchanged.

## 2. Work bottom-up

- Start at the end of the source and find the first ungrouped text while moving upward.
- Consider the text's meaning and purpose, not just shared keywords.
- Compare it with existing groups and their representative texts. Choose an existing group when the thematic fit is clear.
- When assigning a text, also look for closely similar ungrouped texts elsewhere in the source. Assign them to the same group when the fit is clear; do not force borderline texts into it.

## 3. Resolve uncertain matches with the user

If no existing group is a good match:

1. Search both grouped and ungrouped records for similar texts.
2. Present the target text in full, along with full quotes of the closest examples and each example's current group ID.
3. Suggest the closest example's group when appropriate, but ask the user to decide. If there is no useful example, ask whether to create a group or leave the text ungrouped.
4. When offering a group choice, show **all current group IDs**, not just the likely candidates.
5. Wait for the user's choice before changing an uncertain assignment.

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

## 6. Report

Summarize the assignments or group changes, report the remaining ungrouped count, and provide group counts when requested. Link the edited source file.
