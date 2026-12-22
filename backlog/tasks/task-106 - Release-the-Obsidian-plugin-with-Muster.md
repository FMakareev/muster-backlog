---
id: TASK-106
title: Release the Obsidian plugin with Muster
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-22T16:44:08Z'
updated_date: '2026-12-22T16:47:09Z'
labels: []
milestone: m-5
dependencies: []
priority: medium
type: feature
ordinal: 99000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The plugin's version is written by hand in its manifest and nothing builds it for a release, so there is no way to say which build a vault runs or how to get the next one. It shares Muster's version: release-please bumps the manifest and the release carries an archive. A build made straight into a vault names the commit it came from.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 release-please bumps the version in the plugin's manifest together with Muster's
- [ ] #2 The release workflow attaches an archive that unpacks into a vault's plugins folder, and refuses one with the wrong version
- [x] #3 A local build shows the commit it was made from in Obsidian, and says when there were uncommitted changes
- [x] #4 Updating a vault keeps the plugin's settings
- [x] #5 The README tells how to update a vault and how a version is released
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
1. Put the manifest in extra-files of release-please.
2. Add a --release flag to the build; without it the version carries the commit.
3. Add a step to the release workflow, run by hand here first.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The archive was built by hand with the commands of the workflow: one folder, muster-backlog, reporting 1.1.0. The workflow and release-please's bump have not run; they do at the next release, which is what the two open criteria wait for.
<!-- SECTION:NOTES:END -->
