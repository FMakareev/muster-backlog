---
id: TASK-94
title: Make the milestone filter follow the project and list every milestone
status: In Progress
assignee:
  - '@claude'
created_date: '2026-09-08 16:39'
updated_date: '2026-09-08 16:51'
labels: []
milestone: m-2
dependencies:
  - TASK-93
priority: high
type: enhancement
ordinal: 93000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The milestone choices in the filter panel are scraped from the milestone field of the loaded tasks. Three consequences, all of them reported:

1. **The list ignores the project you are looking at.** Focusing a project in the roll narrows the board but not the filter, so the panel keeps offering milestones belonging to projects that are no longer on screen.
2. **A milestone with no tasks is not offered.** Nothing to scrape means nothing to choose, so a milestone made to plan work that has not been written yet cannot be filtered by. This is the "the list does not update" complaint: the authoritative list is the `milestones` store, which the backend already builds and refreshes, and the filter does not read it.
3. **Finished milestones sit among the live ones.** On this registry most milestones are fully done, so the ones with work left in them are buried.

Backend work is not expected: `BoardService.Milestones()` already returns every active milestone of every readable project with its total and done counts.

The hazard this creates is the reason for the last criterion. Narrowing the offered list means a milestone chosen before the narrowing can vanish from the panel while still filtering the board — an empty board with no visible cause and no way to clear it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Focusing a project offers that project's milestones and no others
- [ ] #2 With no project focused, every visible project's milestones are offered
- [ ] #3 Milestones of hidden projects are never offered
- [ ] #4 A milestone with no tasks assigned is offered
- [ ] #5 Milestones with unfinished tasks come before milestones where everything is done
- [ ] #6 A milestone created while the application is running appears in the filter without a restart
- [ ] #7 A chosen milestone that falls outside the current narrowing stays visible and can still be cleared, rather than emptying the board invisibly
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Linters and formatters pass across Go and frontend
- [ ] #2 Automated tests cover the change and the suite is green
- [ ] #3 User-facing behaviour change is reflected in README or docs
- [ ] #4 Commits follow Conventional Commits and are scoped to this task
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Source the milestone choices from the `milestones` store rather than from the milestone field of the loaded tasks. The store is the authoritative list, already refreshed by the watcher, and it holds milestones no task names yet.
2. Keep the task-borne values as well, unioned in. `task edit -m` accepts an id the project does not have, so a task can point at a milestone that is not in the store; sourcing purely from the store would make those tasks unfindable, and they are the ones worth finding.
3. Narrow to the focused project, or to the projects on the board when none is focused. Hidden projects are excluded here rather than in the backend: `Milestones()` returns them on purpose, because the Projects screen manages a hidden project's milestones.
4. Order by what is left to do — milestones with unfinished tasks, then ones with no tasks at all, then ones where everything is done. Done and empty are different states and an empty milestone is somewhere work is going, so it does not belong at the bottom with the finished ones.
5. A chosen milestone that falls outside the narrowing is kept in the list, pressed. Without that, focusing a project would leave an invisible filter emptying the board.
6. Extend `Filters.test.ts`, mounting the panel for each of the seven criteria, then fault-inject the narrowing and the kept choice.
7. README, lint, full suite, and a check in the running application against the real corpus.
<!-- SECTION:PLAN:END -->
