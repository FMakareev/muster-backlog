---
id: TASK-100
title: Find a task by its number
status: Done
assignee:
  - '@claude'
created_date: '2026-10-26 13:52'
updated_date: '2026-10-26 14:10'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Typing a task's number into search should bring that task up first. Today the number is matched as text anywhere: `42` finds every title and body containing those digits before TASK-42 itself, and a body that mentions TASK-42 outranks the task, because the id is the last thing search looks at. A query shaped like an id — a bare number, `#42`, `task-42`, `TASK-42.1`, `doc-4`, `m-2` — should rank the entity with that id first, in every project that has one, then the ids that begin with it, then everything else as before. The board and list text filter should also match the id, so a number typed into it narrows to that task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Searching 42 returns TASK-42 from every project before any title or body hit, and before TASK-420
- [x] #2 Searching task-42, TASK-42 or #42 returns the same first hit as 42; a prefix that names another kind (doc-4, m-2) finds that kind
- [x] #3 A zero-padded id (TASK-042) is found by 42
- [x] #4 A query that is not id-shaped ranks as before: titles, then ids, then bodies
- [x] #5 The board and list text filter matches a task's id as well as its title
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
1. internal/store/store.go: recognise an id-shaped query (optional #, optional <prefix>-, a number with optional dotted subtask part) and, for one, rank first the entities whose id has that number (prefix matched when given, leading zeros ignored per segment), exact number before numbers that merely start with it; then the ordinary pass. In the ordinary pass move the id check ahead of the body check, so a task is never outranked by a body that mentions it. Each entity still appears once.
2. internal/store/search_test.go: a two-project fixture with TASK-4, TASK-42, TASK-420, a zero-padded TASK-042, doc-4, m-4, a draft and a body mentioning TASK-42; assert the orderings in the acceptance criteria, the kinds reached by prefix, and that a non-id query still ranks titles, ids, bodies.
3. frontend/src/lib/ui.ts: the text filter matches the id as well as the title (a leading # ignored); Filters.svelte placeholder says so; a vitest case on visibleTasks.
4. Docs: doc-7 Search section and a README sentence. The MCP search tool shares store.Search, so it gains the same ranking without a change.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
store.Search now has five groups in order: exact id, id beginning with the typed number, title, id contains, body; idquery.go holds the id shape and the ranking. Measured in search_test.go on a two-project fixture (one project zero-padding): 42 -> TASK-42, TASK-042, TASK-420, TASK-042.1, then the title and body hits; task-42/TASK-42/#42/042 agree; doc-4 and m-4 reach their kinds; a bare 4 reaches TASK-4, DRAFT-4, doc-4 and m-4; words rank title, id, body. Filters.test.ts covers the text filter matching an id with and without #. Nothing changed in Search.svelte or the MCP server: both call store.Search.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Searching a number brings up the task with that id first: 42, #42 or task-42 finds TASK-42 in every project that has one, zero-padded or not, then ids that begin with it, then titles and bodies. A prefix picks the kind (doc-4, m-4). Words rank titles, then ids, then bodies, so a task is never outranked by a body mentioning it. The board and list text filter matches an id too. Verified with internal/store/search_test.go (four cases), Filters.test.ts, the full Go and frontend suites and every linter; README and doc-7 describe it.
<!-- SECTION:FINAL_SUMMARY:END -->
