---
id: TASK-94
title: Make the milestone filter follow the project and list every milestone
status: Done
assignee:
  - '@claude'
created_date: '2026-09-08 16:39'
updated_date: '2026-09-08 16:57'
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
- [x] #1 Focusing a project offers that project's milestones and no others
- [x] #2 With no project focused, every visible project's milestones are offered
- [x] #3 Milestones of hidden projects are never offered
- [x] #4 A milestone with no tasks assigned is offered
- [x] #5 Milestones with unfinished tasks come before milestones where everything is done
- [x] #6 A milestone created while the application is running appears in the filter without a restart
- [x] #7 A chosen milestone that falls outside the current narrowing stays visible and can still be cleared, rather than emptying the board invisibly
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
1. Source the milestone choices from the `milestones` store rather than from the milestone field of the loaded tasks. The store is the authoritative list, already refreshed by the watcher, and it holds milestones no task names yet.
2. Keep the task-borne values as well, unioned in. `task edit -m` accepts an id the project does not have, so a task can point at a milestone that is not in the store; sourcing purely from the store would make those tasks unfindable, and they are the ones worth finding.
3. Narrow to the focused project, or to the projects on the board when none is focused. Hidden projects are excluded here rather than in the backend: `Milestones()` returns them on purpose, because the Projects screen manages a hidden project's milestones.
4. Order by what is left to do — milestones with unfinished tasks, then ones with no tasks at all, then ones where everything is done. Done and empty are different states and an empty milestone is somewhere work is going, so it does not belong at the bottom with the finished ones.
5. A chosen milestone that falls outside the narrowing is kept in the list, pressed. Without that, focusing a project would leave an invisible filter emptying the board.
6. Extend `Filters.test.ts`, mounting the panel for each of the seven criteria, then fault-inject the narrowing and the kept choice.
7. README, lint, full suite, and a check in the running application against the real corpus.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The choices now come from the `milestones` store, narrowed to the focused project or to the projects on the board, with the task-borne values unioned in so a dangling reference stays findable — `task edit -m` writes an id the project does not have and reports success, which the README already documents for the bulk bar.

Hidden projects are excluded in the panel rather than in `Milestones()`. The backend returns them deliberately: the Projects screen is where a hidden project's milestones are added, renamed and retired, so removing them there would break that screen. Checked before deciding.

Ordering is three bands rather than two: work left, then nothing in it yet, then everything done. The task asked for unfinished-first; an empty milestone is neither, and putting it at the bottom with the finished ones would bury the milestone somebody just made to plan with.

Verified in the running application against the real corpus (865 tasks, 9 projects, on a copy of the registry — the live `~/.config/muster/projects.yml` untouched):
- 44 chips offered with nothing focused. The registry holds 64 milestones; Treeline and wall_diggers are hidden and hold 20 between them. 64 − 20 = 44, so hidden projects are excluded exactly.
- Ordering: the row opens on milestones with open work and ends on "M4 - Экспорт и упаковка" (3/3), "M5 - UX и навигация" (30/30), "Repository and OSS foundation" (9/9), "SEO photo albums" (15/15), "Task lifecycle and authoring" (11/11).
- Focusing Refloft narrows 44 → 15: its own 14, plus the Muster milestone that was already chosen, still pressed.
- That kept chip is the hazard made visible: with it on and Refloft focused the board reads 0 of 865. Pressing it gives 166 of 865, which is Refloft's whole task count, and the chip then leaves the list.

Seven new tests mount the panel, one per criterion. Four guards fault-injected: dropping the narrowing fails 3, dropping the hidden exclusion fails 1, flattening the ordering fails 1, dropping the kept choice fails 1.

The Chrome extension disconnected after the last check, so no screenshot was taken; the numbers above are the evidence.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The milestone filter now reads the milestones rather than scraping the tasks. It narrows to the focused project (or to the projects on the board), leaves out hidden projects, offers milestones no task has been given yet, and puts what has work left in it first and what is finished last. A milestone chosen before the list narrowed is kept in the list and pressed, so a filter can never go on filtering with nothing on screen saying so.

Verified in the running application over the real corpus: 44 chips offered, which is exactly the 64 milestones in the registry less the 20 belonging to the two hidden projects; the row ends on five milestones that are 3/3, 30/30, 9/9, 15/15 and 11/11; focusing Refloft narrows 44 to 15 — its own 14 plus the chosen Muster one; and with that one still on, the board reads 0 of 865 until the kept chip is pressed, which gives 166 of 865, Refloft's whole count. Seven mounted-panel tests, four guards fault-injected. Full suite green (35 frontend, all Go packages), lint 0 issues, svelte-check 0 errors.
<!-- SECTION:FINAL_SUMMARY:END -->
