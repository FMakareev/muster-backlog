import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atLeast } from "../src/cli";
import { columnsOf, matches } from "../src/project";
import {
  DEFAULT_LOCAL,
  DEFAULT_SETTINGS,
  resolveFolder,
  Store,
} from "../src/store";

function installed(): string {
  try {
    return execFileSync("backlog", ["--version"], { encoding: "utf8" }).trim();
  } catch {
    if (process.env.MUSTER_REQUIRE_BACKLOG_CLI)
      throw new Error("no backlog CLI");
    return "";
  }
}
const version = installed();
const two = version !== "" && atLeast(version, "2.0.0");

let root: string;
let store: Store;
const agree = vi.fn(async () => true);

function open(vault = root, folders: string[] = []): Store {
  store = new Store(
    vault,
    { ...structuredClone(DEFAULT_SETTINGS), folders },
    structuredClone(DEFAULT_LOCAL),
    async () => {},
    () => {},
    agree,
  );
  return store;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "muster-obsidian-"));
  agree.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  store?.close();
  rmSync(root, { recursive: true, force: true });
});

/** A project as git clones it: nothing but a config. */
async function bare(dir: string, name: string): Promise<void> {
  await mkdir(join(dir, "backlog"), { recursive: true });
  writeFileSync(join(dir, "backlog/config.yml"), `project_name: "${name}"\n`);
}

async function addTask(dir: string, id: number, front = ""): Promise<void> {
  await mkdir(join(dir, "backlog/tasks"), { recursive: true });
  writeFileSync(
    join(dir, `backlog/tasks/task-${id} - T.md`),
    `---\nid: TASK-${id}\ntitle: Задача ${id}\nstatus: To Do\n${front}---\n`,
  );
}

describe("reading", () => {
  it("offers the project above an empty vault, and shows it when added", async () => {
    await bare(root, "game");
    await addTask(root, 1);
    const vault = join(root, "kb");
    await bare(vault, "docs");
    await open(vault).open();
    expect(store.projects.map((p) => p.name)).toEqual(["docs"]);
    expect(store.suggestion?.root).toBe(root);

    await store.addFolder(root);
    expect(store.selected?.name).toBe("game");
    expect(store.settings.folders).toEqual([".."]);
    expect(store.suggestion).toBeNull();
  });

  it("names a folder that holds no project", async () => {
    await open(root, ["nowhere"]).open();
    expect(store.problems).toEqual([
      { folder: "nowhere", reason: "no Backlog.md project here" },
    ]);
  });

  it("sees a tasks folder that did not exist when it opened", async () => {
    await bare(root, "one");
    await open().open();
    await addTask(root, 1);
    await vi.waitFor(() => expect(store.selected?.tasks).toHaveLength(1), 5000);
    await addTask(root, 2);
    await vi.waitFor(() => expect(store.selected?.tasks).toHaveLength(2), 5000);
  });

  it("shows the rest when one file is broken", async () => {
    await bare(root, "one");
    await addTask(root, 1);
    writeFileSync(join(root, "backlog/tasks/readme.md"), "# hi");
    await open().open();
    expect(store.selected?.tasks).toHaveLength(1);
    expect(store.selected?.unreadable).toHaveLength(1);
  });

  it("keeps a task whose status the config does not list", async () => {
    await bare(root, "one");
    await addTask(root, 1);
    await open().open();
    const project = store.selected!;
    const lost = { ...project.tasks[0]!, status: "Parked" };
    const last = columnsOf(project.config, [lost]).at(-1);
    expect(last).toMatchObject({ status: "Parked", configured: false });
  });

  it("filters by every word, in any of the fields", async () => {
    await bare(root, "one");
    await addTask(root, 7, "labels: [ui]\nmilestone: m-1\n");
    await open().open();
    const task = store.selected!.tasks[0]!;
    expect(matches(task, { text: "задача UI", milestone: "" })).toBe(true);
    expect(matches(task, { text: "task-7", milestone: "M-1" })).toBe(true);
    expect(matches(task, { text: "задача api", milestone: "" })).toBe(false);
    expect(matches(task, { text: "", milestone: "m-2" })).toBe(false);
  });

  it("resolves folders from the vault and from home", () => {
    expect(resolveFolder("../", "/a/kb")).toBe("/a");
    expect(resolveFolder("/x/y", "/a/kb")).toBe("/x/y");
    expect(resolveFolder("~/z", "/a")).not.toContain("~");
  });
});

describe.skipIf(version === "")(`writing with ${version}`, () => {
  beforeEach(async () => {
    const flags = two
      ? ["--no-agent-instructions"]
      : ["--integration-mode", "none"];
    execFileSync(
      "backlog",
      ["init", "One", "--defaults", "--no-git", ...flags],
      {
        cwd: root,
        stdio: "ignore",
      },
    );
    await open().open();
  });

  const file = () => {
    const dir = join(root, "backlog/tasks");
    return readFileSync(join(dir, readdirSync(dir)[0]!), "utf8");
  };

  it("creates and edits a task, and the file says so", async () => {
    const project = store.selected!;
    const id = await store.create(project, {
      title: `-- "100%" $(touch x) цитата`,
      description: "one\n\n- three `x`",
      status: "To Do",
      priority: "high",
      milestone: "",
      assignee: "@ann, Bob",
      criteria: ["-first, with a comma", "second"],
    });
    const task = () => store.find(root, id)!.task;
    expect(task()).toMatchObject({
      title: `-- "100%" $(touch x) цитата`,
      description: "one\n\n- three `x`",
      priority: "high",
      assignee: ["@ann", "Bob"],
    });
    expect(task().criteria.map((c) => c.text)).toEqual([
      "-first, with a comma",
      "second",
    ]);

    await store.edit(project, id, { field: "status", value: "In Progress" });
    await store.edit(project, id, {
      field: "criterion",
      index: 2,
      checked: true,
    });
    await store.edit(project, id, { field: "notes", value: "a\n\nb" });
    await store.edit(project, id, {
      field: "comment",
      value: "hello\n\nthere",
    });
    await store.edit(project, id, { field: "assignee", value: "@ann" });
    await store.edit(project, id, { field: "assignee", value: "@bob" });
    expect(task()).toMatchObject({
      status: "In Progress",
      notes: "a\n\nb",
      assignee: ["@bob"],
    });
    expect(task().criteria.map((c) => c.checked)).toEqual([false, true]);
    expect(task().comments[0]?.body).toBe("hello\n\nthere");
    expect(file()).toContain("status: In Progress");

    await store.edit(project, id, { field: "assignee", value: "" });
    expect(task().assignee).toEqual([]);
  });

  it("reports what the CLI said when it refuses", async () => {
    await expect(
      store.edit(store.selected!, "TASK-404", {
        field: "status",
        value: "Done",
      }),
    ).rejects.toThrow(/TASK-404/);
  });

  it("asks before 2.x first runs in a project, and once", async () => {
    const blank = {
      title: "T",
      description: "",
      status: "",
      priority: "",
      milestone: "",
      assignee: "",
      criteria: [],
    };
    agree.mockResolvedValue(false);
    const refused = store.create(store.selected!, blank);
    if (two) await expect(refused).rejects.toThrow("Nothing was changed");
    else await refused;
    agree.mockResolvedValue(true);
    await store.create(store.selected!, blank);
    await store.create(store.selected!, blank);
    expect(agree).toHaveBeenCalledTimes(two ? 2 : 0);
    expect(store.selected!.tasks).toHaveLength(two ? 2 : 3);
  });
});
