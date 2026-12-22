// The only writer. Everything that changes a project is one backlog command.

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

export const MINIMUM_VERSION = "1.50.1";

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

export class CliError extends Error {}

export interface Program {
  file: string;
  /** Arguments that come before the command's own. */
  before: string[];
}

export interface Host {
  platform: NodeJS.Platform;
  /** Inside Flatpak the CLI and Node live outside the sandbox. */
  flatpak: boolean;
  home: string;
  env: NodeJS.ProcessEnv;
}

export function currentHost(): Host {
  return {
    platform: process.platform,
    flatpak: process.platform === "linux" && existsSync("/.flatpak-info"),
    home: homedir(),
    env: process.env,
  };
}

/** Compares dotted versions number by number. */
export function atLeast(version: string, wanted: string): boolean {
  const parts = (value: string) =>
    value.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  const have = parts(version);
  const need = parts(wanted);
  for (let i = 0; i < 3; i++) {
    const gap = (have[i] ?? 0) - (need[i] ?? 0);
    if (gap !== 0) return gap > 0;
  }
  return true;
}

function nodeVersions(home: string): string[] {
  const root = join(home, ".nvm/versions/node");
  try {
    return readdirSync(root)
      .sort((a, b) => (atLeast(a.slice(1), b.slice(1)) ? -1 : 1))
      .map((version) => join(root, version, "bin"));
  } catch {
    return [];
  }
}

/**
 * Where package managers put programs. An application started from a desktop
 * launcher has none of these on its PATH, and neither would the CLI, which is
 * itself a script that looks for node.
 */
export function binFolders(host: Host): string[] {
  const { home, env } = host;
  // A sandbox's own PATH says nothing about the machine outside it.
  const inherited = host.flatpak ? [] : (env.PATH ?? "").split(delimiter);
  const known =
    host.platform === "win32"
      ? [
          env.APPDATA && join(env.APPDATA, "npm"),
          env.LOCALAPPDATA && join(env.LOCALAPPDATA, "pnpm"),
          env.LOCALAPPDATA && join(env.LOCALAPPDATA, "pnpm", "bin"),
          join(home, ".bun", "bin"),
          env.ProgramFiles && join(env.ProgramFiles, "nodejs"),
        ]
      : [
          join(home, ".local/share/pnpm"),
          join(home, ".local/share/pnpm/bin"),
          join(home, "Library/pnpm"),
          ...nodeVersions(home),
          join(home, ".bun/bin"),
          join(home, ".volta/bin"),
          join(home, ".npm-global/bin"),
          join(home, ".local/bin"),
          "/home/linuxbrew/.linuxbrew/bin",
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/bin",
        ];
  return [...new Set([...inherited, ...known])].filter(
    (dir): dir is string => typeof dir === "string" && dir !== "",
  );
}

/**
 * Turns a path into something that can be started. On Windows npm installs a
 * batch file, and cmd.exe cuts an argument at its first line break, so the
 * script behind it is run directly.
 */
export function programFor(
  path: string,
  host: Host,
  exists: (path: string) => boolean = existsSync,
): Program | null {
  if (host.platform !== "win32" || !/\.(cmd|bat)$/i.test(path)) {
    return { file: path, before: [] };
  }
  const dir = dirname(path);
  const script = join(dir, "node_modules", "backlog.md", "cli.js");
  if (!exists(script)) return null;
  const node = [dir, ...binFolders(host)]
    .map((folder) => join(folder, "node.exe"))
    .find(exists);
  return node ? { file: node, before: [script] } : null;
}

export class Cli {
  private program: Program | null = null;
  private path: string;
  private queue: Promise<unknown> = Promise.resolve();
  version = "";

  constructor(
    /** An explicit path from the settings, or empty to search. */
    private readonly configured: string,
    private readonly host: Host = currentHost(),
  ) {
    this.path = binFolders(host).join(delimiter);
  }

  /** Finds the CLI and checks its version, once. */
  async ready(): Promise<void> {
    if (this.program) return;
    const explicit = this.configured.trim();
    if (explicit !== "") {
      const reason = await this.accept(explicit);
      if (reason) throw new CliError(`${explicit}: ${reason}`);
      return;
    }

    const names =
      this.host.platform === "win32"
        ? ["backlog.exe", "backlog.cmd"]
        : ["backlog"];
    let refused = "";
    for (const dir of binFolders(this.host)) {
      for (const name of names) {
        const candidate = join(dir, name);
        // Flatpak shows the host's home but not its /usr, so a path that
        // cannot be seen there is still worth trying outside.
        const hidden =
          this.host.flatpak && !candidate.startsWith(this.host.home);
        if (!hidden && !existsSync(candidate)) continue;
        const reason = await this.accept(candidate);
        if (!reason) return;
        if (!hidden) refused ||= `${candidate}: ${reason}`;
      }
    }

    // The profile is where a person wrote down an unusual place.
    const told = await this.askShell();
    if (told) {
      const reason = await this.accept(told);
      if (!reason) return;
      refused ||= `${told}: ${reason}`;
    }
    throw new CliError(
      refused ||
        "The backlog command was not found. Install it with npm install -g backlog.md, or set its path in the plugin's settings.",
    );
  }

  /** Tries one path. Returns why it will not do, or nothing. */
  private async accept(path: string): Promise<string> {
    const program = programFor(path, this.host);
    if (!program) return "the script behind this batch file was not found";
    let result: Result;
    try {
      // From the home folder: from 2.0 any command in a project may migrate it.
      result = await this.start(program, ["--version"], this.host.home);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    const version = /\d+\.\d+\.\d+/.exec(result.stdout)?.[0];
    if (result.code !== 0 || !version) {
      return result.stderr.trim() || "it does not answer --version";
    }
    if (!atLeast(version, MINIMUM_VERSION)) {
      return `version ${version} is too old, ${MINIMUM_VERSION} or newer is needed`;
    }
    this.program = program;
    this.version = version;
    return "";
  }

  private async askShell(): Promise<string> {
    if (this.host.platform === "win32") return "";
    const mark = "__backlog__";
    const script = `printf '${mark}%s${mark}%s${mark}' "$(command -v backlog)" "$PATH"`;
    try {
      const result = await this.start(
        { file: "/bin/sh", before: [] },
        [
          "-c",
          `exec "\${SHELL:-/bin/sh}" -lic '${script.replace(/'/g, `'\\''`)}'`,
        ],
        this.host.home,
      );
      const [, path = "", shellPath = ""] = result.stdout.split(mark);
      if (!path.startsWith("/")) return "";
      this.path = `${shellPath}${delimiter}${this.path}`;
      return path;
    } catch {
      return "";
    }
  }

  /** Runs one command in a project. Commands never overlap. */
  run(cwd: string, args: string[]): Promise<string> {
    const next = this.queue.then(async () => {
      await this.ready();
      if (!this.program)
        throw new CliError("The backlog command is not available.");
      const result = await this.start(this.program, args, cwd);
      if (result.code !== 0) {
        const said = (result.stderr.trim() || result.stdout.trim()).replace(
          /^error:\s*/i,
          "",
        );
        throw new CliError(said || `backlog ended with code ${result.code}`);
      }
      return result.stdout;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  /**
   * The project's latest commits, a "name<tab>email" line for each. Empty when
   * there is no git, no repository or no commit.
   */
  async commitAuthors(root: string): Promise<string> {
    const args = ["-c", "log.showSignature=false", "-C", root, "log"];
    args.push("-n", "5000", "--format=%aN%x09%aE");
    try {
      // From the home folder: Windows would run a git.exe lying in the project.
      const program = { file: "git", before: [] };
      const result = await this.start(program, args, this.host.home);
      return result.code === 0 ? result.stdout : "";
    } catch {
      return "";
    }
  }

  private start(
    program: Program,
    args: string[],
    cwd: string,
  ): Promise<Result> {
    let file = program.file;
    let all = [...program.before, ...args];
    let env: NodeJS.ProcessEnv = { ...this.host.env };
    // Windows may spell it Path, and two spellings are two variables.
    for (const key of Object.keys(env)) {
      if (key.toUpperCase() === "PATH") delete env[key];
    }
    env.PATH = this.path;
    if (this.host.flatpak) {
      all = [
        "--host",
        "--watch-bus",
        `--directory=${cwd}`,
        `--env=PATH=${this.path}`,
        file,
        ...all,
      ];
      file = "/usr/bin/flatpak-spawn";
      env = this.host.env;
    }
    return new Promise((done, fail) => {
      const child = spawn(file, all, {
        cwd: this.host.flatpak ? undefined : cwd,
        env,
        // Without input a question gets an end of file, not a hang.
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        timeout: 30_000,
      });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (part) => (stdout += part));
      child.stderr.setEncoding("utf8").on("data", (part) => (stderr += part));
      child.on("error", fail);
      child.on("close", (code, signal) =>
        signal
          ? fail(new CliError("backlog did not answer in 30 seconds"))
          : done({ code: code ?? 1, stdout, stderr }),
      );
    });
  }
}

export interface NewTask {
  title: string;
  description: string;
  status: string;
  priority: string;
  milestone: string;
  assignee: string;
  criteria: string[];
}

export function createArgs(task: NewTask): string[] {
  const args = ["task", "create"];
  if (task.description.trim()) args.push("-d", task.description);
  if (task.status) args.push("-s", task.status);
  if (task.priority) args.push("--priority", task.priority);
  if (task.milestone) args.push("-m", task.milestone);
  if (task.assignee) args.push("-a", task.assignee);
  for (const item of task.criteria) args.push("--ac", item);
  // Last and after --, so a title may begin with a dash.
  args.push("--plain", "--", task.title);
  return args;
}

/** The id of a new task: "Task X-1 - Title" in 1.x, "Created task X-1" in 2.x. */
export function createdId(output: string): string {
  return (
    /^(?:Created task|Task) ([\p{L}\p{N}_-]+-[\d.]+)/mu.exec(output)?.[1] ?? ""
  );
}

export type Edit =
  | { field: "status" | "priority" | "title"; value: string }
  | { field: "description" | "plan" | "notes"; value: string }
  | { field: "assignee" | "milestone"; value: string }
  | { field: "criterion" | "done"; index: number; checked: boolean }
  | { field: "comment"; value: string }
  | { field: "label"; value: string; remove: boolean };

export function editArgs(id: string, edit: Edit, version: string): string[] {
  const flags = (): string[] => {
    switch (edit.field) {
      case "status":
        return ["-s", edit.value];
      case "assignee":
        // 2.0 refuses an empty name and has a flag for it; 1.x has no flag.
        return edit.value.trim() === "" && atLeast(version, "2.0.0")
          ? ["--clear-assignees"]
          : ["-a", edit.value];
      case "milestone":
        return edit.value === "" ? ["--clear-milestone"] : ["-m", edit.value];
      case "criterion":
        return [
          edit.checked ? "--check-ac" : "--uncheck-ac",
          String(edit.index),
        ];
      case "done":
        return [
          edit.checked ? "--check-dod" : "--uncheck-dod",
          String(edit.index),
        ];
      case "label":
        return [edit.remove ? "--remove-label" : "--add-label", edit.value];
      default:
        return [`--${edit.field}`, edit.value];
    }
  };
  return ["task", "edit", id, ...flags()];
}

/** The revision 2.0 prints when it refuses to replace an assignee. */
export function takeOver(message: string): string {
  return /--take-over ([0-9a-f]+)/.exec(message)?.[1] ?? "";
}
