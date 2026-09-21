---
id: TASK-97
title: Give text fields room between the caret and the focus ring
status: Done
assignee:
  - '@claude'
created_date: '2026-09-12 19:25'
updated_date: '2026-09-21 23:37'
labels: []
dependencies: []
priority: medium
type: bug
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The focus ring is drawn two pixels inside a control's border. In a text field with little or no inner padding the caret at the start of a line lands on top of it, so it is impossible to tell which line the caret is on, or whether it is in the field at all.

Textareas are the worst of it: nothing in the stylesheet claims them, so Tailwind's reset leaves them with no padding, no border and a transparent background, while the inputs beside them in the same form are drawn as fields. Every textarea in the application is affected — the inbox capture field, the draft editor, the section and criteria editors, the new-task and new-document forms.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Textareas are drawn as fields, on the same surface, border, radius and type as the inputs next to them
- [x] #2 The caret at the start of a line is clearly separated from the focus ring in both inputs and textareas
- [x] #3 Placeholder, disabled and selection treatments still apply to textareas
- [x] #4 A test guards the field styling so the rule cannot silently lose a control again
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Linters and formatters pass across Go and frontend
- [x] #2 Automated tests cover the change and the suite is green
- [x] #3 User-facing behaviour change is reflected in README or docs
- [x] #4 Commits follow Conventional Commits and are scoped to this task
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add textarea to the native-form-control rule in frontend/src/app.css so it gets the same surface, border, radius and type as the inputs beside it, and to the disabled rule, which had the same gap.
2. Raise that rule's inner padding so the caret clears the focus ring, which the global :focus-visible draws 2px wide and 2px inside the border.
3. Add a textarea-only rule for the body line height and the resize grip, and leave checkbox, radio and select's arrow padding alone.
4. Add frontend/src/lib/fields.test.ts: apply app.css to bare controls in jsdom and read getComputedStyle, rather than asserting on the text of the rule. Vitest stubs stylesheets, so set css: true in vitest.config.ts.
5. Run the frontend lint, check and test tasks, and the Go ones.
6. Note the field treatment in the Using Muster document.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Textarea was never named in the stylesheet, so Tailwind's reset left it with no padding, no border and a transparent background while the input above it in the same form was drawn as a field. Added it to the native-form-control rule and raised that rule's padding from 0.15/0.4rem to 0.25/0.5rem, so the caret clears the focus ring, which the global :focus-visible draws 2px wide and 2px inside the border — 4px of the control. A second, textarea-only rule restores the body line height for text that is written rather than filled in, and keeps the vertical resize grip.

Joining the shared rule also moves textareas from body type to the data type the inputs use. That is the point rather than a side effect: a 13px description under an 11px title is what made these forms look unfinished.

Verified in frontend/src/lib/fields.test.ts by applying the stylesheet to bare controls in jsdom and reading getComputedStyle, not by reading the rule's text. Reverting either half of the change fails it: 'textarea backgroundColor: expected rgba(0, 0, 0, 0) to be var(--color-ink)' and 'textarea padding-left: expected 0 to be greater than 4'. Vitest stubs stylesheets with an empty string by default, so vitest.config.ts now sets css: true.

The disabled rule had the same gap as the field rule: it named select and input and not textarea, so the inbox capture field stayed full strength while it was refusing input. Fixed alongside, and the test now reads a disabled control of each kind. The placeholder rule already named textarea and is asserted through the parsed rule, since jsdom will not compute a pseudo-element.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Every textarea in the application was invisible: the stylesheet's native-form-control rule named select and the inputs but not textarea, so Tailwind's reset left it with no padding, no border and a transparent background, and the caret at the start of a line landed under the focus ring, which is drawn 2px inside the border. Textarea now joins that rule and the disabled rule, its inline padding is 0.5rem so the caret clears the 4px the ring covers, and a textarea-only rule keeps the body line height and the resize grip for text that is written rather than filled in.

Verified by frontend/src/lib/fields.test.ts, which applies app.css to bare controls in jsdom and reads getComputedStyle: the field surface, the disabled tone, the placeholder treatment and the padding against the ring, for a textarea, both input forms and a select. Restoring the old rule fails it on both counts. Frontend lint, svelte-check and 57 tests pass; golangci-lint and go test -tags gtk3 ./... pass.
<!-- SECTION:FINAL_SUMMARY:END -->
