import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  atLeast,
  binFolders,
  createArgs,
  createdId,
  editArgs,
  programFor,
  takeOver,
  type Host,
} from "../src/cli";

const host = (over: Partial<Host>): Host => ({
  platform: "linux",
  flatpak: false,
  home: "/home/me",
  env: { PATH: "/usr/bin" },
  ...over,
});

describe("the command line", () => {
  it("compares versions by number", () => {
    expect(atLeast("1.57.4", "1.50.1")).toBe(true);
    expect(atLeast("1.9.0", "1.50.1")).toBe(false);
    expect(atLeast("2.0.0", "2.0.0")).toBe(true);
  });

  it("keeps a title that begins with a dash out of the options", () => {
    const args = createArgs({
      title: "--help",
      description: "a\n\nb",
      status: "To Do",
      priority: "",
      milestone: "",
      assignee: "@ann, Bob",
      criteria: ["one", "two"],
    });
    expect(args.slice(-2)).toEqual(["--", "--help"]);
    expect(args.filter((a) => a === "--ac")).toHaveLength(2);
    expect(args[args.indexOf("-a") + 1]).toBe("@ann, Bob");
    expect(args).toContain("a\n\nb");
    expect(args).not.toContain("--priority");
  });

  it("clears an assignee the way each version understands", () => {
    const edit = { field: "assignee", value: "" } as const;
    expect(editArgs("T-1", edit, "1.57.4").slice(3)).toEqual(["-a", ""]);
    expect(editArgs("T-1", edit, "2.0.5").slice(3)).toEqual([
      "--clear-assignees",
    ]);
  });

  it("reads the id of a new task, whatever the prefix", () => {
    expect(createdId("File: /x/task-9.md\n\nTask STORY-12 - Title\n===")).toBe(
      "STORY-12",
    );
    expect(createdId("Task TASK-3.1 - Title")).toBe("TASK-3.1");
    expect(createdId("Created task TASK-2\nFile: /x")).toBe("TASK-2");
    expect(createdId("nothing")).toBe("");
  });

  it("reads the revision 2.0 asks to repeat", () => {
    expect(takeOver("repeat with --take-over 3fa9c1 to confirm")).toBe(
      "3fa9c1",
    );
  });
});

describe("finding it", () => {
  it("does not trust a sandbox's PATH", () => {
    expect(binFolders(host({ env: { PATH: "/app/bin" } }))).toContain(
      "/app/bin",
    );
    expect(
      binFolders(host({ flatpak: true, env: { PATH: "/app/bin" } })),
    ).not.toContain("/app/bin");
  });

  it("runs the script behind npm's batch file on Windows", () => {
    const windows = host({ platform: "win32", env: {} });
    const dir = "/npm";
    const cmd = join(dir, "backlog.cmd");
    const script = join(dir, "node_modules/backlog.md/cli.js");
    const node = join(dir, "node.exe");
    const having =
      (...files: string[]) =>
      (path: string) =>
        files.includes(path);
    expect(programFor(cmd, windows, having(script, node))).toEqual({
      file: node,
      before: [script],
    });
    expect(programFor(cmd, windows, having(node))).toBeNull();
    expect(programFor("/bin/backlog", host({}))).toEqual({
      file: "/bin/backlog",
      before: [],
    });
  });
});
