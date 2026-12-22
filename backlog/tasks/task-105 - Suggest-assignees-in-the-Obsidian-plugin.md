---
id: TASK-105
title: Suggest assignees in the Obsidian plugin
status: Done
assignee:
  - '@claude'
created_date: '2026-12-22T16:44:06Z'
updated_date: '2026-12-22T16:47:09Z'
labels: []
milestone: m-5
dependencies: []
priority: medium
type: feature
ordinal: 98000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The assignee is a bare text field in the plugin's task window and is missing from the new task form, so a name has to be remembered and typed exactly. The people are known: the authors in the project's git history, and whoever the project's tasks are already assigned to.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task window and the new task form suggest the project's git authors and the assignees its tasks already have
- [x] #2 One person with several names under one email is offered once, and bots are not offered
- [x] #3 A name outside the list can still be typed, and several can be given
- [x] #4 Clearing the field and pressing Enter leaves the task with nobody
- [x] #5 A project without git or commits still offers the assignees in use
- [x] #6 It works in the Flatpak build of Obsidian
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
1. Read authors with git log, started the way the CLI is.
2. Use Obsidian's own input suggestions on both assignee fields.
3. Test against real git repositories, and drive it in Obsidian.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Names are offered as @name, because the CLI's assignee filter is exact and @name is how projects write it. Git reads the latest 5000 commits and starts from the home folder, since Windows would run a git.exe lying in a project.

Driven in Obsidian 1.15.1 from Flathub on a copy of a real project: 8 steps for this and the 17 earlier ones, each write confirmed in the file. It found that a click in a field already focused did not open the list; fixed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Both assignee fields of the Obsidian plugin suggest the assignees in use and the authors in git. 34 tests pass on Backlog.md 1.50.1, 1.57.4 and 2.0.5.
<!-- SECTION:FINAL_SUMMARY:END -->
