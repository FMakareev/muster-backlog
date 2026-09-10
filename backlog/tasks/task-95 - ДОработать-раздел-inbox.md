---
id: TASK-95
title: Quick capture form in the inbox
status: In Progress
assignee:
  - '@claude'
created_date: '2026-09-10 19:26'
updated_date: '2026-09-10 19:50'
labels:
  - frontend
  - inbox
milestone: m-3
dependencies: []
priority: high
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Capturing a thought for a future task is too expensive today: the only way is the New task form, opened with n, with the inbox checkbox ticked, and a title plus a description to fill in. A thought does not arrive as a title and a body.

The inbox screen gets a capture form that is always there, above the list of waiting notes: one text field and a project picker, nothing else. The first line of the text becomes the note's title, because Backlog.md captures a note by its title and refuses one without; everything after it is the description. When the first line runs past 80 characters the title is cut at a word boundary and the whole text goes into the description, so nothing typed is lost to the cut.

The form borrows every habit the New task form already has for notes: the project starts on the one focused in the roll, or the one the last note went to, or the first registered; alt+[ and alt+] move between projects from inside the text; ctrl+enter submits; a capture is confirmed in place and the form clears itself for the next thought; nothing typed is lost when the write fails. Pressing i while already in the inbox puts the caret into the field, and the interface shows that key on the form rather than hiding it.

The New task form keeps its inbox mode for notes that need a priority, a milestone or acceptance criteria. This form is for the thought; that one is for the note that is already half a task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The inbox screen shows a capture form above the list of notes at all times, with only a text field and a project picker
- [x] #2 The first line of the text becomes the title; the lines after it become the description; a single line makes a note with no description
- [x] #3 A first line longer than 80 characters gives a title cut at a word boundary, and the full text is kept in the description
- [x] #4 The project picker starts on the focused project, then the one the last note went to, then the first registered; changing the focused project in the roll changes the form's project
- [x] #5 alt+[ and alt+] switch project without leaving the text; ctrl+enter submits
- [x] #6 Pressing i while in the inbox with no field focused puts the caret into the capture field, and the form shows that key
- [x] #7 A successful capture is confirmed without stealing focus, clears the form and remembers the project for the next note
- [x] #8 A failed capture keeps the text as typed and shows the reason
- [x] #9 The title rule is covered by unit tests; the README paragraph on the inbox describes the form
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Linters and formatters pass across Go and frontend
- [x] #2 Automated tests cover the change and the suite is green
- [x] #3 User-facing behaviour change is reflected in README or docs
- [ ] #4 Commits follow Conventional Commits and are scoped to this task
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. notes.ts: pure splitNote(text) that returns {title, description}. First non-empty line is the title; the rest, trimmed of leading blank lines, is the description. A first line over 80 characters is cut at the last space before the limit (or hard at 80 if there is none) with an ellipsis, and the description then holds the whole text. Covered by notes.test.ts under vitest.
2. Inbox.svelte: a capture panel between the header strip and the list. One textarea, a select over healthy unhidden projects, a Capture button, and a hint line showing ctrl+enter, alt+[ ], and i. The project is initialised with defaultProject() and follows focusedProject whenever it changes to a usable project; a manual pick otherwise sticks.
3. Submission goes through the existing BoardService.CaptureNote with the split title and description and an empty project field, as NewTask does. On success: refresh(), a short notice naming the project, rememberProject(), clear the text, keep focus in the textarea. On failure: notify with the CLI's reason, text untouched.
4. Keyboard: the form stops propagation of its own keydowns so screen keys do not fire while typing; alt+[ ] cycle project; ctrl+enter submits. A window keydown listener in Inbox focuses the textarea on a bare i when no field is focused, alongside the Shell handler that already selects the inbox screen.
5. No Go changes: CaptureNote already takes the whole field surface and refuses an empty title, which the split makes unreachable from this form.
6. README: extend the Inbox paragraph with the quick form and the title rule. Run lint, svelte-check, vitest, go test; verify in the browser against a real project with the file read off disk, including the 80-character cut and the failure path.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
No Go change was needed: CaptureNote already takes the whole draft surface and refuses an empty title, and the split makes an empty title unreachable from the form. The title rule lives in notes.ts as a pure function (first non-empty line; over 80 characters cut at the last space with an ellipsis, whole text kept as the description) so it is tested without a DOM.

The project picker follows the focused project by acting on the change of focus rather than on its state, with the manual alt+[ ] pick read untracked: otherwise every re-run of the effect would snap a pick back to the focused project. A project list reloading underneath the form does not undo the pick either. Unfocusing and refocusing the same project counts as a change.

The keydown handler sits on the textarea and the select rather than the form, which is what svelte-check's a11y rule asks for; the bare-i listener is on the window and ignores any focused field, so the letter is typed rather than eaten.

Verified headlessly with Playwright against the server build (-tags server,gtk3) over two scratch projects, reading the draft files off disk: a three-line note arrived as title plus two-line description; a 113-character first line gave a title ending in an ellipsis inside 80 characters with the full text in the description and the hint shown under the field; alt+] moved the picker to the second project and the file landed there; the picker stayed on that project for the next note; focusing the other project in the roll moved the picker; i from the body focused the field; a drafts folder made unwritable kept every word in the field with the CLI's EACCES in the notice. Frontend: eslint, prettier, svelte-check clean; vitest 53 tests. Go: golangci-lint 0 issues; go test -tags gtk3 ./... green. The Claude browser extension, the Playwright MCP and the DevTools MCP were all unavailable in this session, so the check ran through a local Playwright script against the cached Chromium instead.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The inbox screen carries a quick capture form above the list of notes: one text field and a project picker. The first line is the title, the rest the description; a first line over 80 characters is cut at a word with the whole text kept as the description, and the form says so while it applies. The picker follows the focused project, alt+[ ] switch it from inside the text, ctrl+enter captures, i in the inbox puts the caret in the field and is shown on the form. A capture clears the form, keeps focus, confirms in place and remembers the project; a failed one keeps the text with the CLI's reason. Verified through a headless browser against a server build with the files read off disk, plus unit tests for the title rule and a component test for the form. README updated.
<!-- SECTION:FINAL_SUMMARY:END -->
