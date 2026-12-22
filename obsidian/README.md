# Muster Backlog for Obsidian

A [Backlog.md](https://github.com/MrLesk/Backlog.md) board in a tab of your vault. It works on its own: the Muster application is not needed.

It shows the vault's own backlog and any other project folder you name, one at a time. Cards are dragged between columns, a task opens in a window where its status, priority, milestone, assignee, texts, criteria and comments can be changed, and new tasks are created from the board. What an agent or an editor changes appears by itself.

## Install and update

The plugin is not in Obsidian's catalogue. There are two ways to get it, and the same steps install and update it. The plugin's settings are kept.

**From a release.** Each release of Muster carries `muster-obsidian-<version>.zip`. Unpack it into the vault's `.obsidian/plugins/`, over the old folder if there is one.

**From the sources.** In the repository, after `pnpm install`:

```sh
wails3 task obsidian VAULT=/path/to/vault
# or, without the Wails CLI
pnpm --dir obsidian run build --vault /path/to/vault
```

The first time, restart Obsidian, turn on **Muster Backlog** under Settings, Community plugins, and open the board from the ribbon or with the command _Open the board_. After an update, turn the plugin off and on there, or run the command _Reload app without saving_.

Desktop only. Tested in Obsidian 1.15.1 from Flathub on Linux; macOS and Windows have not been tried.

## Projects outside the vault

A vault is often a folder inside the project it documents. When the vault shows no tasks and there is a project above it, the board offers to add it. Any other folder goes into the settings, one on each line: absolute, from `~`, or relative to the vault. Relative ones survive when the vault's settings are shared through git.

## Assignees

The field suggests the people the project's tasks are already assigned to, then the authors of its latest 5000 commits, written as `@name`. Any other name can be typed, and several are separated by commas.

## The backlog command

Reading needs nothing. Changing a task runs the `backlog` command, 1.50.1 or newer, and the board then shows what the file says. The command is looked for where package managers put it, and outside the sandbox when Obsidian is a Flatpak, which needs the `org.freedesktop.Flatpak` permission the Flathub build has. If it is somewhere else, set its path in the settings.

Backlog.md 2 rewrites the files of an older project the first time it runs in one. Opening a board never runs it, and before the first change in each project the plugin asks.

## Keys

| Key                       | What it does                          |
| ------------------------- | ------------------------------------- |
| Arrows                    | Walk the cards                        |
| `Shift` with left / right | Move the card to the next column      |
| `Enter`                   | Open the task                         |
| `Ctrl`/`Cmd` + `Enter`    | Save the text being written in a task |

## What it does not do

Reordering inside a column, drafts, archiving, and the archive are left to the `backlog` command or to Muster. Documents and decisions are ordinary notes when the backlog is inside the vault.

## Versions

The plugin has Muster's version and is released with it; nothing is bumped by hand. Merging the release pull request writes the new version into `manifest.json` and attaches the archive to the release.

A build between releases needs no release at all. Its version carries the commit, such as `1.1.0+92727a5`, with `.modified` when there were uncommitted changes, and Obsidian shows it in the list of community plugins.
