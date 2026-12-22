// What the plugin knows: the projects it shows, kept current from disk, and
// the one way to change them.

import { parseYaml } from "obsidian";
import { join, relative, resolve } from "node:path";
import { homedir } from "node:os";
import {
  atLeast,
  Cli,
  CliError,
  createArgs,
  createdId,
  editArgs,
  takeOver,
  type Edit,
  type NewTask,
} from "./cli";
import {
  discover,
  discoverAbove,
  readProject,
  watchProject,
  type Location,
  type Project,
} from "./project";
import type { Task } from "./parse";
import { authors, candidates } from "./people";

/** Kept in the plugin's data.json, which a vault in git shares. */
export interface Settings {
  /** Project folders besides the vault: absolute, ~ or relative to the vault. */
  folders: string[];
  cliPath: string;
}

export const DEFAULT_SETTINGS: Settings = { folders: [], cliPath: "" };

/** Kept on this machine only: paths and choices that are nobody else's. */
export interface Local {
  /** The project shown last, by its folder. */
  selected: string;
  /** Projects whose upgrade by Backlog.md 2 was agreed to. */
  upgradeAgreed: string[];
}

export const DEFAULT_LOCAL: Local = { selected: "", upgradeAgreed: [] };

export function resolveFolder(folder: string, vault: string): string {
  const value = folder.trim();
  if (value === "~" || value.startsWith("~/") || value.startsWith("~\\")) {
    return join(homedir(), value.slice(1));
  }
  return resolve(vault, value);
}

export class Store {
  projects: Project[] = [];
  /** Folders from the settings that hold no project, or cannot be read. */
  problems: { folder: string; reason: string }[] = [];
  /** A project above the vault that is not shown yet, to be offered. */
  suggestion: Location | null = null;
  loaded = false;

  private listeners = new Set<() => void>();
  private stops: (() => void)[] = [];
  private generation = 0;
  private cli: Cli;
  /** Git authors by project folder, asked for once until the next open(). */
  private authors = new Map<string, Promise<string[]>>();

  constructor(
    readonly vault: string,
    readonly settings: Settings,
    private readonly local: Local,
    private readonly save: () => Promise<void>,
    private readonly saveLocal: () => void,
    /** Asks before Backlog.md 2 first runs in a project. */
    private readonly agreeToUpgrade: (
      project: Project,
      version: string,
    ) => Promise<boolean>,
  ) {
    this.cli = new Cli(settings.cliPath);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  get selected(): Project | undefined {
    return (
      this.projects.find((p) => p.location.root === this.local.selected) ??
      // An empty backlog in the vault should not hide a full one beside it.
      this.projects.find((p) => p.tasks.length > 0) ??
      this.projects[0]
    );
  }

  select(root: string): void {
    this.local.selected = root;
    this.saveLocal();
    this.emit();
  }

  async settingsChanged(): Promise<void> {
    this.cli = new Cli(this.settings.cliPath);
    await this.save();
    await this.open();
  }

  async addFolder(root: string): Promise<void> {
    // Relative, so that the setting holds wherever the vault is cloned. On
    // Windows another drive has no relative path and stays absolute.
    this.settings.folders.push(relative(this.vault, root));
    this.local.selected = root;
    this.saveLocal();
    await this.settingsChanged();
  }

  /** Checks the CLI and returns its version. */
  async cliVersion(): Promise<string> {
    await this.cli.ready();
    return this.cli.version;
  }

  /** Finds every project and starts watching it. */
  async open(): Promise<void> {
    const generation = ++this.generation;
    const projects: Project[] = [];
    const problems: Store["problems"] = [];
    const roots = new Set<string>();
    const wanted = [
      { folder: "", root: resolve(this.vault) },
      ...this.settings.folders
        .filter((folder) => folder.trim() !== "")
        .map((folder) => ({ folder, root: resolveFolder(folder, this.vault) })),
    ];
    for (const { folder, root } of wanted) {
      if (roots.has(root)) continue;
      roots.add(root);
      try {
        const location = await discover(root);
        if (location) projects.push(await readProject(location, parseYaml));
        // A vault without a backlog is ordinary; a folder somebody named is not.
        else if (folder) {
          problems.push({ folder, reason: "no Backlog.md project here" });
        }
      } catch (error) {
        problems.push({
          folder: folder || "this vault",
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const above = await discoverAbove(this.vault).catch(() => null);
    if (generation !== this.generation) return;

    this.stopWatching();
    this.authors.clear();
    this.projects = projects;
    this.problems = problems;
    this.suggestion = above && !roots.has(above.root) ? above : null;
    this.loaded = true;
    for (const project of projects) {
      const { location } = project;
      this.stops.push(watchProject(location, () => void this.reload(location)));
    }
    this.emit();
  }

  private async reload(location: Location): Promise<Project | undefined> {
    const generation = this.generation;
    let fresh: Project;
    try {
      fresh = await readProject(location, parseYaml);
    } catch {
      // The config is being replaced; the watcher calls again when it is back.
      return undefined;
    }
    if (generation !== this.generation) return undefined;
    const at = this.projects.findIndex(
      (p) => p.location.root === location.root,
    );
    if (at < 0) return undefined;
    this.projects[at] = fresh;
    this.emit();
    return fresh;
  }

  find(root: string, id: string): { project: Project; task: Task } | undefined {
    const project = this.projects.find((p) => p.location.root === root);
    const task = project?.tasks.find((t) => t.id === id);
    return project && task ? { project, task } : undefined;
  }

  /** Who a task of this project can be given to. */
  async people(root: string): Promise<string[]> {
    let fromGit = this.authors.get(root);
    if (!fromGit) {
      fromGit = this.cli.commitAuthors(root).then(authors);
      this.authors.set(root, fromGit);
    }
    const found = await fromGit;
    const project = this.projects.find((p) => p.location.root === root);
    return candidates(project?.tasks ?? [], found);
  }

  /**
   * The first 2.x command in a project rewrites its files, so it is not run
   * there before the person has said yes.
   */
  private async run(project: Project, args: string[]): Promise<string> {
    const { root } = project.location;
    await this.cli.ready();
    if (
      atLeast(this.cli.version, "2.0.0") &&
      !this.local.upgradeAgreed.includes(root)
    ) {
      if (!(await this.agreeToUpgrade(project, this.cli.version))) {
        throw new CliError("Nothing was changed.");
      }
      this.local.upgradeAgreed.push(root);
      this.saveLocal();
    }
    return this.cli.run(root, args);
  }

  async edit(project: Project, id: string, edit: Edit): Promise<void> {
    await this.cli.ready();
    const args = editArgs(id, edit, this.cli.version);
    try {
      try {
        await this.run(project, args);
      } catch (error) {
        // 2.0 wants the replacement of an assignee said twice. The person was
        // looking at the current one while typing over it.
        const revision =
          edit.field === "assignee" && error instanceof CliError
            ? takeOver(error.message)
            : "";
        if (!revision) throw error;
        await this.run(project, [...args, "--take-over", revision]);
      }
    } finally {
      await this.reload(project.location);
    }
    if (edit.field === "status") {
      // An exit code is a claim; the file is the fact.
      const now = this.find(project.location.root, id)?.task.status;
      if (now?.toLowerCase() !== edit.value.toLowerCase()) {
        throw new CliError(`${id} is still ${now ?? "missing"}.`);
      }
    }
  }

  async create(project: Project, task: NewTask): Promise<string> {
    const output = await this.run(project, createArgs(task));
    const fresh = await this.reload(project.location);
    const id = createdId(output);
    if (fresh && id && !fresh.tasks.some((t) => t.id === id)) {
      throw new CliError(`backlog reported ${id}, but there is no such task.`);
    }
    return id;
  }

  private stopWatching(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
  }

  close(): void {
    this.generation++;
    this.stopWatching();
    this.listeners.clear();
  }
}
