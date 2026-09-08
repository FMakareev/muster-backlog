---
id: TASK-93
title: Tell apart milestones that share an id across projects
status: In Progress
assignee:
  - '@claude'
created_date: '2026-09-08 16:39'
updated_date: '2026-09-08 16:49'
labels: []
milestone: m-2
dependencies: []
priority: high
type: bug
ordinal: 92000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The milestone filter identifies a milestone by the raw string in a task's frontmatter, which is a per-project id such as `m-0`. Ids repeat in every project, so the filter merges milestones that have nothing to do with each other.

Measured on the author's own registry: the visible projects hold 44 milestones between them, and every one of their task files names a milestone in the range `m-0`..`m-13`. The filter therefore offers 14 choices for 44 milestones. This is what "the filter is limited to a few milestones" means.

Choosing one is worse than the count suggests. The chip is labelled from the first task that happens to carry the value, so a chip reading "Repository and OSS foundation" (Muster's `m-0`) also keeps the `m-0` tasks of Refloft, CarcassonneLike, jade-palace, online_shopping_roguelike and elevator-operator. The label names one milestone and the filter matches six.

A milestone is only identified by its project and its id together. That pair has to be what the filter carries and what it matches on.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Two projects that both declare m-0 are offered as two separate choices, not one
- [x] #2 Choosing one project's milestone keeps that project's tasks and drops the tasks another project filed under the same id
- [x] #3 A task that names its milestone by title rather than by id is matched by the same choice
- [x] #4 A choice is readable when two projects give their milestones the same title
- [x] #5 Tests cover the collision across projects and the title-versus-id reference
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
1. Reproduce first. Add a failing test that seeds two projects each holding an `m-0` with a different title, and assert the filter offers two choices and that choosing one drops the other project's tasks.
2. Put the identity in one place: a `milestoneKey(project, value, list)` beside `milestoneOf`/`milestoneLabel` in `board.ts`, joining project and resolved id with the same NUL the ref key already uses. It resolves through `milestoneOf` so a task naming its milestone by title lands on the same key as one naming it by id, and falls back to the raw value when the milestone is unknown.
3. `visibleTasks` in `ui.ts` matches milestones on that key rather than on the raw frontmatter string, which means it subscribes to the `milestones` store.
4. `Filters.svelte` builds the milestone group from those keys, labels each by its title, and appends the project name only where two offered milestones read identically — a qualifier on all 44 would be noise, one on an ambiguous pair is the answer.
5. Fault-inject: revert the key to the raw value and confirm the collision test fails.
6. `wails3 task lint` and the full suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured before designing. In the author's registry the nine visible projects hold 44 milestones and every task file names one in the range m-0..m-13: the panel offered 14 chips for 44 milestones, and each chip filtered across every project that had numbered that far.

The identity now lives in one function, `milestoneKey` in `board.ts`, joining the project path and the resolved id with the same NUL `refKey` already uses. It resolves through `milestoneOf`, so a task naming its milestone by title and one naming it by id land on the same key; a value naming nothing keeps its own spelling rather than being dropped, because a dangling reference is exactly the task worth finding.

`visibleTasks` matches on that key and therefore subscribes to the milestones store. `Filters.svelte` now offers `{value, label}` choices for every group rather than raw strings — which also removed the old `label()`, whose lookup for the project (`first task carrying this value`) was the same bug in its labelling.

Two milestones with the same title are qualified by project, and only those two. A qualifier on all 44 chips is a qualifier nobody reads.

Verified in the running application, not only in tests: server build against a copy of the real registry (the live `~/.config/muster/projects.yml` untouched), 863 tasks over 9 projects. The milestone row now renders 44 chips — the exact count the files hold. Choosing Muster's "Daily use: editing, views and filters" (m-2) leaves 14 of 863 on the board and all 14 name that milestone; before the change the same chip would also have kept the m-2 of Refloft, CarcassonneLike and storefront.

Fault-injected both guards: dropping the project from the key fails 3 tests, and skipping the title-to-id resolution fails 1.
<!-- SECTION:NOTES:END -->
