---
id: decision-4
title: Copy attached files into backlog/assets directly
date: '2026-09-26 22:58'
status: accepted
---
## Context

Decision-3 says writes go only through the `backlog` CLI, and that if the CLI cannot express something it is a limit to work within rather than a reason to write a file ourselves. TASK-99 asks for screenshots and recordings to be attached to a note from the inbox.

Backlog.md has a place for such files and no command for them. Its own guidelines document `backlog/assets/` as where task images live, `![name](assets/images/shot.png)` as the reference a task writes, and `backlog browser` serves the folder at `/assets/<path>` (BACK-316, BACK-449 in its repository). The documented workflow is in two steps: copy the file into the folder, then reference it through the CLI. Measured on 1.50.1: `task create --draft --ref assets/images/shot.png` writes the reference into `references:`, and `draft promote` carries it into the task.

So the reference is fully expressible through the CLI. The file itself is not, and never will be through a task command: it is not part of the format, it is content the format points at.

## Decision

**The file is copied into `backlog/assets/` directly by Muster.** Into `images/`, `videos/` or `files/` by kind, named with the date, the original name as a slug and a short random tail, created exclusively so nothing is ever overwritten. **The reference still goes through the CLI**, as the note's description and `references`, exactly as decision-3 requires.

Muster reads back only from `assets/`. A reference is normalised to `assets/<path>` (the `../assets/` form a document writes is accepted), anything with a `..` segment, an absolute path or a scheme is refused, and a request that resolves outside the folder is a 404 that does not say why — the same answer Backlog.md's server gives.

The two rules decision-3 protects are kept: no field, convention or file of Muster's own is added to the format, and nothing Backlog.md would parse is written by anything but the CLI. What is written directly is a file the CLI would never read.

## Consequences

- A pasted screenshot is on disk before the note is captured, so a note abandoned afterwards leaves a file in `assets/`. Stated in the interface and the guide rather than hidden; a stage-then-write design would have cost the preview and gained little, since Backlog.md's own workflow copies first too.
- A recording lands in the repository. Whether that belongs in git is the project's decision, not Muster's; the folder is Backlog.md's and the file is where its guidelines say to put it.
- The window gains one route that reads the disk, `/project-assets?project=&file=`, limited to a registered project's `assets/` folder. Every other request it serves is the embedded frontend.
- Drops arrive from the desktop as paths and are copied on disk, so a large file never crosses the bridge; a paste crosses it as base64, which is what a paste is sized for.
- Files attached in the panel's section editor and in the documents editor are not covered here; they are follow-up work on the same mechanism.
