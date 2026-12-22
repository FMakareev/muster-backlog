---
id: TASK-103
title: Build and release Muster for Windows
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-22T14:04:01Z'
updated_date: '2026-12-22T14:26:19Z'
labels: []
milestone: m-4
dependencies: []
priority: high
type: feature
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Releases carry Linux packages only, and the README calls Windows unknown because nothing builds or tests it. The author needs a Windows build. The Wails scaffolding exists but has never been run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Windows amd64 installer and a standalone executable build from Linux with one documented command
- [x] #2 Both Windows binaries report the released version
- [x] #3 The Windows code paths that find and run the backlog CLI are covered by tests
- [ ] #4 Release automation attaches the Windows artefacts and lists them in SHA256SUMS
- [x] #5 The README says what Windows needs and what has not been tested there
- [ ] #6 The installed application passes the smoke checklist on a real Windows machine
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
1. Stamp the version and build both programs and the installer from Linux.
2. Run the CLI safely through npm's batch file.
3. Attach the artefacts in the release workflow and test on windows-latest in CI.
4. Check under Wine, document.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
npm installs backlog as a batch file, and cmd.exe cuts an argument at a line break and expands percent signs. Muster now reads the batch file and starts what is behind it.

Checked under Wine with Node 24.11.0 and Backlog.md 2.0.5: the silent install, both version reports, and muster-mcp.exe from the installed folder finding npm's CLI outside PATH and writing a multi-line text with %PATH% and Cyrillic intact. The Windows builds of the Go tests pass there; tests whose stand-in is a shell script are skipped.

Not checked: the window itself, which needs WebView2 and a real Windows machine, and the changed workflows, which have not run yet. Criteria 4 and 6 wait for those.
<!-- SECTION:NOTES:END -->
