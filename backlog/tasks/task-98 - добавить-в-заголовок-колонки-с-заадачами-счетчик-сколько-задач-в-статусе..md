---
id: TASK-98
title: Count the cards in each board column's header
status: Done
assignee:
  - '@claude'
created_date: '2026-09-26 20:51'
updated_date: '2026-10-01 12:41'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A column of a board over several projects can hold more cards than fit on screen, and nothing on the board says how many. The column header should carry the number of cards it currently shows, so the size of a status is read from the header rather than by scrolling. The count follows what is on the board: the focused project and the active filters narrow it, since the question it answers is how many are in front of you.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every board column header shows the number of cards in that column
- [x] #2 The count follows the focused project and the active filters, and is 0 for an empty column
- [x] #3 The counter is styled like the board's other figures: monospaced, tabular, faint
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
1. SVAR Kanban already renders a counter when a column carries cardLimit: true (`.wx-count` in Column.svelte, measured on 2.6.0: it prints column.cards.length, and a number would print n/limit and mark the column over the limit). Pass cardLimit: true on every column in Board.svelte; no limit number, since Muster sets no WIP limit on the board.
2. Style .wx-count in app.css next to the other kanban overrides: font-mono, tabular-nums, text-chalk-faint, no over-limit colouring.
3. Test: mount Board in vitest with two columns and cards split across them plus a focused project, and assert the header counts, including 0 for an empty column.
4. Docs: one sentence in README's board paragraph and in doc-7 'The board'.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
SVAR Kanban 2.6.0 renders the counter itself when a column has cardLimit: true (.wx-count in Column.svelte); a number would print n/limit and mark the column over the limit, so only true is passed. Styled in app.css beside the other kanban overrides. Board.test.ts mounts the board in jsdom and reads the headers: 3/1/0 over two projects, 2/0/0 with one focused, never a slash and never .wx-over.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Every board column header now shows how many cards it holds, counted as shown: the focused project and the filters narrow it, an empty column says 0, and it is a count rather than a limit. Done by passing cardLimit: true to the kanban widget's columns and styling its counter like the board's other figures. Verified with Board.test.ts (vitest, three cases), eslint, prettier, svelte-check; README and the guide describe it.
<!-- SECTION:FINAL_SUMMARY:END -->
