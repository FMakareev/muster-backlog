---
id: TASK-99
title: Attach files to a note from the inbox
status: In Review
assignee:
  - '@claude'
created_date: '2026-09-26 21:59'
updated_date: '2026-10-26 14:11'
labels: []
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
чсто задачи требуют визуализации в виде видео или скриншота, нужна возможность быстро вставить их взадачи.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pasting an image into the inbox capture field writes it under backlog/assets/images/ and inserts a Markdown image link at the caret
- [ ] #2 A file dropped on the field or chosen with the attach button is copied under backlog/assets/ and listed in the note's references
- [x] #3 Images referenced as assets/... render in the task panel for tasks and notes
- [x] #4 No asset write or read leaves the project's backlog/assets directory
- [x] #5 A failed copy keeps the typed text and states the reason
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
Ground truth (measured 2026-09-26 against Backlog.md 1.50.1 and its repository):
- Backlog.md's native place for files is `backlog/assets/<any subpath>`; the documented Markdown form is `![name](assets/images/shot.png)` (BACK-449, agent-guidelines "Task Images"), and `backlog browser` serves it at `/assets/<rel>` (BACK-316). There is no CLI command for assets: the documented workflow is copy the file in, then reference it through the CLI. So storing under `assets/` and referencing it from the description and `--ref` adds nothing to the format.
- `task create --draft` takes `--ref <file path>`, so a note can carry its files; `task edit` still refuses DRAFT ids, so the existing revise-by-recapture path applies.
- Muster today strips `src="assets/..."` (only `/`, `./`, `../`, `data:image/` survive) and resolves `../assets/...` against the webview origin, so the canonical form renders as a blocked gap. Wails v3 exposes AssetOptions.Middleware for serving from disk, EnableFileDrop for native file drops (paths, no bytes through JS), and OpenFileDialog; its clipboard is text-only, so pasted images come from the webview's ClipboardEvent.

1. Go, `internal/app`: add an asset store. `StoreAsset(projectPath, name, kind, bytes)` for pasted data and `StoreAssetFile(projectPath, sourcePath)` for dropped or picked files. Writes into `<backlog dir>/assets/images|videos|files/<yyyy-mm-dd>-<slug>-<short id>.<ext>`, never overwrites, rejects names that escape the folder, returns the `assets/<rel>` path for Markdown. This write is direct (no CLI command exists); the note itself still goes through the CLI. Record that as a decision (`backlog decision create`).
2. Go, `main.go` + `internal/app`: an asset route on the Wails asset server via Middleware, e.g. `GET /project-assets/<registered project index or hash>/<rel>` serving only from that project's `backlog/assets`, rejecting `..` and absolute paths, with a small MIME map (png/jpg/jpeg/gif/svg/webp/avif/pdf/txt plus webm/mp4/mov), 404 for missing.
3. Go, `internal/backlogcli` + `drafts.go`: `NewTask.References` passed as repeated `--ref`; `DraftEdit.References`; ReviseDraft carries them across. Verify on 1.50.1 that `task create --draft --ref` lands in `references:` (measure, then note the result).
4. Frontend, `markdown.ts`: in the sanitiser hook rewrite `assets/...` and `../assets/...` in `src` and `href` to the route from step 2 using `RenderOptions.project`; keep everything else blocked as now; links to non-image assets open outside the window (system handler), never navigate the webview. Tests in `markdown.test.ts`.
5. Frontend, shared Svelte action `attachable` for a textarea: on paste with files, on drop, and on an Attach button (file dialog for large videos) store the asset through step 1 and insert `![name](assets/...)` for images or `[name](assets/...)` for anything else at the caret; keep a list of attached paths on the form; show pending/failed state beside the field, keep the text on failure. Wire it into the inbox capture field (`Inbox.svelte`) and the New task form description (`NewTask.svelte`); attached paths go out as References on capture.
6. Rendering in the pile and panel: a note or task with images shows them through step 4; the inbox row says "1 image" or "1 file" next to the wait, read from References. No thumbnails in the pile.
7. Tests: Go unit tests for the store (naming, uniqueness, traversal, unknown extension) and the route (200 with type, 404, traversal); testcli check that `--ref` is emitted for drafts; vitest for the markdown rewrite and for paste/drop inserting Markdown in the inbox.
8. Docs: README inbox paragraph and doc-7 "The inbox" say what happens on paste, where the file goes, that it is copied directly, and that a discarded note leaves its file in `assets/`; doc-3 gets a line on `assets/`.
9. Out of this task, filed as follow-ups: attaching from the task panel section editor (`--add-ref` exists there) and from the documents editor; an in-app <video> player.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured on Backlog.md 1.50.1: `task create --draft --ref assets/images/shot.png` writes the reference into `references:` and `draft promote` carries it into the task. Backlog.md's own repository documents `backlog/assets/` as the place for task images (BACK-316 serves it at /assets/<rel>, BACK-449 documents `![name](assets/images/shot.png)`); the `backlog/attachments` folder in issue #691 is that author's own convention, not the format's.

Go: new package internal/assets (Write/Copy/Normalise/Resolve/Serve), BoardService.StorePastedFile / StoreFile / OpenAsset, AssetMiddleware on /project-assets?project=&file= limited to a registered project's assets folder, EnableFileDrop on the window with WindowFilesDropped republished as muster:files:dropped carrying the drop target's element id. NewTask/DraftEdit/NewTaskInput carry References, emitted as repeated --ref.

Frontend: assets.ts (reference normalising and the route URL), attach.ts (snippet, caret insertion, base64), AttachBar.svelte under the inbox capture field, the inbox rewrite form and the New task description; markdown.ts rewrites assets/... and ../assets/... in src to the route and marks non-image asset links data-asset for Markdown.svelte to open through OpenAsset; TaskRelations opens asset references the same way; the pile lists a note's asset references by name.

Decision-4 records why the file copy is direct. Follow-ups not started (need approval): the same bar in the task panel's section editor (task edit --add-ref exists) and in the documents editor; an in-app <video> element instead of opening a recording outside the window.

2026-10-26: EventFilesDropped is now registered with application.RegisterEvent (it was emitted unregistered, which works but warns), and the frontend takes the FilesDropped type from the generated bindings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A note in the inbox takes files: paste a screenshot, drop a file from the desktop, or pick one with the button under the field. The file is copied into the project's own backlog/assets/ (images/, videos/ or files/ by kind, dated and suffixed so names never collide), a Markdown line for it goes in at the caret, and the reference goes out with the note through `task create --draft --ref`; a rewritten note keeps its files. Pictures referenced as assets/... are shown wherever a body is read, fetched only from the project's assets folder through the new /project-assets route; recordings and documents open outside the window. The same bar sits under the description in the New task form.

Verified with: go test ./... (internal/assets store, naming, traversal and serving; internal/app store, route limited to registered projects, references kept through capture and rewrite; backlogcli --ref); vitest (markdown rewrite and blocking, snippet insertion, paste through the inbox form calling StorePastedFile and sending references, failed paste keeping the text); golangci-lint, eslint, prettier, svelte-check all clean; the built binary starts with the middleware and file drop enabled. Not verified by a machine: a real desktop drop and the file dialog (AC #2), which need a hand on the window - left unchecked for that reason.
<!-- SECTION:FINAL_SUMMARY:END -->
