---
id: TASK-94
title: Make the milestone filter follow the project and list every milestone
status: To Do
assignee: []
created_date: '2026-09-08 16:39'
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
