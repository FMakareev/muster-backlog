---
id: TASK-96
title: Let the project roll collapse to a rail
status: Done
assignee:
  - '@claude'
created_date: '2026-09-11 23:00'
updated_date: '2026-09-21 23:47'
labels: []
dependencies: []
priority: medium
type: feature
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The project roll is 14rem of permanent width down the left edge. On a narrow window, or while reading a task in the centred view, that width is the difference between a readable board and a cramped one, and the roll is not what the person is looking at. Let it collapse to a narrow rail and stay collapsed across restarts.

Collapsing must not hide what the roll is for. A focused project narrows the board, so the rail still has to say which project is focused and still let the focus be dropped — a board narrowed by something nobody can see is a board that empties for no visible reason.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The roll can be collapsed to a narrow rail and expanded again from a control in the interface
- [x] #2 A keyboard key toggles the roll, and the control shows that key the way the rest of the chrome does
- [x] #3 The collapsed state is written to Muster's settings and survives a restart
- [x] #4 While collapsed, every shown project is still reachable: focus can be set and dropped from the rail, and the focused project is identifiable there
- [x] #5 The key is ignored while a text field has focus, like every other screen key
- [x] #6 Tests cover collapsing, restoring, focusing from the rail, and that the state is saved
- [x] #7 README and the Using Muster document describe the collapse and its key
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
1. Add RollCollapsed to internal/settings: a bool with yaml roll_collapsed and json rollCollapsed, false by default, nothing to normalise. Cover it in settings_test.go the way the other preferences are, and regenerate the frontend bindings.
2. In frontend/src/lib/ui.ts, expose rollCollapsed as a computed over the settings store and a toggleRoll() that writes it back through BoardService.SaveSettings, like cycleGrouping and toggleTaskView do.
3. Rewrite ProjectRoll.svelte so the nav renders either the full roll or a rail. The rail keeps one focus control per shown project - the project's colour, its name as the accessible name, its count in the title - so focusing and unfocusing survive the collapse and the focused project is still identifiable. The toggle sits at the head of both, showing its key the way the rest of the chrome does.
4. Add the key to Shell.svelte's window handler. Use [ : it is free, it reads as collapsing to the left, and the handler already gives every key up while a text field has focus.
5. Add a --spacing-rail token beside --spacing-roll in app.css.
6. Extend ProjectRoll.test.ts: the collapsed rail still offers every project by name, focus set and dropped from it, the toggle writes the setting, and the expanded roll comes back.
7. Run the frontend and Go gates.
8. Describe the collapse and its key in README and in the Using Muster document.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The roll's own comment said it never collapses, on the grounds that a registered project should always be on screen. The rail is the way to keep that while giving the width back: every shown project is still a control on it, drawn as its colour — outlined when it is not focused, filled when it is — with the name and the count in the title. Focus can be set and dropped from the rail, which is what keeps a narrowed board explained.

RollCollapsed lives in internal/settings beside group_by and task_view, so it survives a restart, and ui.ts exposes it as rollCollapsed with a toggleRoll() that writes through SaveSettings. Bindings regenerated with wails3.

[ is the key: free, reads as folding to the left, and alt+[ in the inbox does not collide because the handler returns on any modifier. The hidden-projects opener gained an explicit aria-label — the roll toggle also carries aria-expanded, and the two tests that had used that attribute as a unique marker would otherwise have been asking about the wrong button.

Verified in the built application, run in server mode against a copy of the registry under a scratch XDG_CONFIG_HOME so nothing of the real configuration was written: [ folded the roll and opened it again, a rail mark focused a project (the strip went to '86 of 1209 tasks · 1 of 12 projects') and unfocused it, the focused mark drew filled, roll_collapsed: true appeared in the settings file, and a full reload came back collapsed. The same run confirmed TASK-97: the new-task form's description and criteria are drawn as fields now.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The project roll folds down to a 2rem rail, from the control that used to be its heading or with the [ key, and RollCollapsed in Muster's settings remembers which. The rail keeps every shown project as its own control — its colour, outlined normally and filled when focused, with the name and count in the title — so focus can be set and dropped there and a board narrowed to one project still says why.

Verified in the built application run in server mode against a copy of the registry under a scratch XDG_CONFIG_HOME: the key folded and reopened the roll, a rail mark narrowed the window to one project and gave the rest back, the focused mark drew filled, roll_collapsed: true landed in the settings file, and a full reload came back collapsed. Covered by tests too — ProjectRoll.test.ts for the toggle, the projects the rail carries and focusing from it, and a new Shell.test.ts for the key, including that it is left alone while a field has the caret. Frontend lint, svelte-check and 62 tests pass; golangci-lint and go test -tags gtk3 ./... pass.
<!-- SECTION:FINAL_SUMMARY:END -->
