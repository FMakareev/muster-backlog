---
id: TASK-104
title: Show a Backlog.md board inside Obsidian
status: Done
assignee:
  - '@claude'
created_date: '2026-12-22T15:23:06Z'
updated_date: '2026-12-22T16:40:29Z'
labels: []
milestone: m-5
dependencies: []
priority: high
type: feature
ordinal: 97000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The author's vaults live in Obsidian and their backlogs are Backlog.md projects, but reading the board means leaving for a terminal or a browser. An Obsidian plugin draws the board in a tab of the vault: the vault's own backlog and any other project folder named in its settings. The jade-palace kb vault is the test case: it has an empty backlog of its own and belongs to a game whose 94 tasks sit one folder above the vault, in Cyrillic. The plugin follows decision-3: it reads the markdown and writes only through the backlog CLI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The board of the vault's own backlog and of a folder outside the vault both show in a tab
- [x] #2 A card moved to another column, and a task created or edited from the plugin, are written by the backlog CLI and confirmed from disk
- [x] #3 A change made by an agent or an editor appears without a reload
- [x] #4 It works in the Flatpak build of Obsidian, where the CLI is outside the sandbox
- [x] #5 Opening a board never runs the CLI, so Backlog.md 2 migrates nothing until the person writes
- [x] #6 It follows the vault's theme, light and dark, and works from the keyboard
- [x] #7 Parsing agrees with the format samples in testdata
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
1. A pnpm workspace package, obsidian/, in plain TypeScript on Obsidian's API.
2. Read the files directly and write through the CLI, as decision-3 says.
3. Test the parser on testdata, the writes on three CLI versions, and the whole in a real Obsidian.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The parser gives the same result as the Go one on the 94 tasks of jade-palace and the 93 of this project.

Driven in Obsidian 1.15.1 from Flathub with its own profile, on a copy of the kb vault and the game's backlog: 17 steps, each write confirmed in the file. The first run found a defect: a field changed while another was being written was dropped without a word. Edits now queue.

With 2.0.5, opening the board changed no file, cancelling the question changed none, and the first agreed write changed eight, which is the migration.

data.json holds only the extra folders and the CLI path, because a vault's settings are often in git. The selected project and the agreed upgrades stay in Obsidian's local storage.

Not done: ordering inside a column, drafts, archiving. Not tried: macOS, Windows. The plugin is not in Obsidian's catalogue, which wants a repository with manifest.json at its root.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
obsidian/ is a plugin that shows Backlog.md projects as a board in a tab of a vault, the vault's own and any folder outside it, and changes tasks through the backlog command.
<!-- SECTION:FINAL_SUMMARY:END -->
