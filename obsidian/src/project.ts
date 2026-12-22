// Finding a Backlog.md project on disk and reading it.
//
// Files are read with Node rather than through the vault: a project may sit
// outside the vault, and Obsidian does not index a .backlog folder.

import { watch, type FSWatcher } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import {
  compareIds,
  compareTasks,
  parseConfig,
  parseMilestone,
  parseTask,
  type Config,
  type ParseYaml,
  type Task,
} from "./parse";

export interface Location {
  root: string;
  dataDir: string;
  configPath: string;
}

export interface Milestone {
  id: string;
  title: string;
}

export interface Project {
  location: Location;
  name: string;
  config: Config;
  tasks: Task[];
  milestones: Milestone[];
  /** Files in tasks/ that could not be read as a task. */
  unreadable: { path: string; reason: string }[];
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Probes in the CLI's own order: backlog/, .backlog/, then a root config. */
export async function discover(root: string): Promise<Location | null> {
  for (const folder of ["backlog", ".backlog"]) {
    for (const name of ["config.yml", "config.yaml"]) {
      const configPath = join(root, folder, name);
      if (await isFile(configPath)) {
        return { root, dataDir: join(root, folder), configPath };
      }
    }
  }
  const configPath = join(root, "backlog.config.yml");
  if (!(await isFile(configPath))) return null;
  const named = /^\s*backlog_directory\s*:\s*(.+?)\s*$/m.exec(
    await readFile(configPath, "utf8"),
  );
  const custom = (named?.[1] ?? "").replace(/^["']|["']$/g, "");
  if (custom === "") return null;
  const dataDir = resolve(root, custom);
  const inside = relative(root, dataDir);
  if (inside.startsWith("..") || isAbsolute(inside)) return null;
  return (await isDirectory(dataDir)) ? { root, dataDir, configPath } : null;
}

/** The nearest folder above that is a project, for a vault inside a repository. */
export async function discoverAbove(root: string): Promise<Location | null> {
  let dir = dirname(root);
  while (dir !== dirname(dir)) {
    const found = await discover(dir);
    if (found) return found;
    dir = dirname(dir);
  }
  return null;
}

async function markdownIn(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => !e.isDirectory() && e.name.toLowerCase().endsWith(".md"))
      .map((e) => join(dir, e.name));
  } catch (error) {
    // init creates every folder, but git keeps no empty ones, so a clone of a
    // fresh project has none of them.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function readProject(
  location: Location,
  yaml: ParseYaml,
): Promise<Project> {
  const config = parseConfig(await readFile(location.configPath, "utf8"), yaml);
  const project: Project = {
    location,
    name: config.name || basename(location.root),
    config,
    tasks: [],
    milestones: [],
    unreadable: [],
  };

  const taskFiles = await markdownIn(join(location.dataDir, "tasks"));
  await Promise.all(
    taskFiles.map(async (path) => {
      let raw: string;
      try {
        raw = await readFile(path, "utf8");
      } catch (error) {
        // A rename between listing and reading: the next event reads again.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        project.unreadable.push({ path, reason: String(error) });
        return;
      }
      try {
        project.tasks.push(parseTask(raw, path, yaml));
      } catch (error) {
        project.unreadable.push({
          path,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );
  project.tasks.sort(compareTasks);

  for (const path of await markdownIn(join(location.dataDir, "milestones"))) {
    try {
      project.milestones.push(
        parseMilestone(await readFile(path, "utf8"), yaml),
      );
    } catch {
      // A milestone that cannot be read costs a name, not the board.
    }
  }
  project.milestones.sort((a, b) => compareIds(a.id, b.id));
  return project;
}

export function milestoneTitle(project: Project, value: string): string {
  const found = project.milestones.find(
    (m) => m.id.toLowerCase() === value.toLowerCase(),
  );
  return found?.title ?? value;
}

export interface Column {
  status: string;
  tasks: Task[];
  /** False for a status the config does not list, which nothing can move to. */
  configured: boolean;
}

/**
 * The configured columns, then any status only the files know. A task whose
 * status was renamed in the config must not vanish from the board.
 */
export function columnsOf(config: Config, tasks: Task[]): Column[] {
  const columns: Column[] = config.statuses.map((status) => ({
    status,
    tasks: [],
    configured: true,
  }));
  for (const task of tasks) {
    const same = (c: Column) =>
      c.status.toLowerCase() === task.status.toLowerCase();
    let column = columns.find(same);
    if (!column) {
      column = { status: task.status, tasks: [], configured: false };
      columns.push(column);
    }
    column.tasks.push(task);
  }
  return columns;
}

export interface Filter {
  text: string;
  milestone: string;
}

export function matches(task: Task, filter: Filter): boolean {
  if (
    filter.milestone !== "" &&
    task.milestone.toLowerCase() !== filter.milestone.toLowerCase()
  ) {
    return false;
  }
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [task.id, task.title, ...task.labels, ...task.assignee]
    .join("\n")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/**
 * Calls back shortly after anything in the project changes. Folders are
 * watched one by one, since a recursive watch is not dependable on Linux, and
 * again on every event, because tasks/ may only just have appeared.
 */
export function watchProject(
  location: Location,
  changed: () => void,
): () => void {
  const watchers = new Map<string, FSWatcher>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const fire = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (closed) return;
      open();
      changed();
    }, 150);
  };
  const open = () => {
    const folders = new Set([
      location.dataDir,
      dirname(location.configPath),
      join(location.dataDir, "tasks"),
      join(location.dataDir, "milestones"),
    ]);
    for (const dir of folders) {
      if (watchers.has(dir)) continue;
      try {
        const watcher = watch(dir, fire);
        const drop = () => {
          watcher.close();
          watchers.delete(dir);
        };
        watcher.on("error", drop);
        // Deleting a watched folder ends the watch without an error.
        watcher.on("change", (event, name) => {
          if (event === "rename" && String(name) === basename(dir)) drop();
        });
        watchers.set(dir, watcher);
      } catch {
        // Not there yet; the parent's watcher reports when it is.
      }
    }
  };

  open();
  return () => {
    closed = true;
    clearTimeout(timer);
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
  };
}
