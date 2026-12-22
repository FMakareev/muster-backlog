---
id: TASK-101
title: Find out whether OpenKnowledge can show the Muster board
status: Done
assignee:
  - '@claude'
created_date: '2026-12-22T14:03:56Z'
updated_date: '2026-12-22T15:21:55Z'
labels: []
dependencies: []
references:
  - https://github.com/inkeep/open-knowledge
priority: high
type: spike
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The author now keeps project documentation in OpenKnowledge and wants the backlog visible there rather than in a second window. OpenKnowledge has a Plugins section in its settings, which suggests a plugin could draw it; whether outside code can be loaded there, and what else would do the job if not, is unknown.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 It is stated, from the OpenKnowledge source and docs, whether a third party can write a plugin
- [x] #2 Every other way to show a board on an OpenKnowledge page is listed with what blocks it
- [x] #3 The most promising way is tried against the real board and its result recorded
- [x] #4 A recommendation says whether to build it and at what cost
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
1. Read the OpenKnowledge source and docs for a plugin API.
2. List the other ways a page can show something live.
3. Try the best one in the real desktop application with an isolated profile.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenKnowledge has no third-party plugin API: its docs call a plugin an optional capability that ships with OpenKnowledge, Slidev is the only one, and the settings screen hard-codes it. A Muster plugin would be an upstream change or a fork (GPL-3.0, CLA).

Other ways:
- html preview block: sandboxed, its CSP allows https and wss only, so it cannot reach a local server. A static snapshot only.
- Embed component: takes any http(s) address and works with a loopback one.
- backlog browser inside Embed: sends no X-Frame-Options, but shows one project.

Tried: Muster built with the Wails server tag, loaded in the OpenKnowledge 1.2.0 desktop window through an iframe with the attributes Embed uses. The board and the task panel worked with live data. The frame was injected, not saved in a page, and OpenKnowledge on the web was not tried.

Blocker for shipping: Wails server mode checks neither Origin nor Host. A request with a foreign Origin was answered, so any website open in a browser could read and write tasks.

Decided on 2026-12-22 not to build it: the vault this was wanted for moved from OpenKnowledge to Obsidian.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A plugin is not possible. A live board on an OpenKnowledge page is, through Embed and a loopback mode of Muster. The cost is a serve mode with a Host and Origin check and a token, plus its tests. It contradicts the README's 'not a server', so whether to build it is a product decision and nothing was added.
<!-- SECTION:FINAL_SUMMARY:END -->
