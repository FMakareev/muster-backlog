import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse as yaml } from "yaml";
import { compareIds, compareTasks, parseConfig, parseTask } from "../src/parse";

// The same samples the Go parser is tested on.
const samples = join(import.meta.dirname, "../../testdata/backlog-format");

function sample(...path: string[]) {
  const dir = join(samples, ...path.slice(0, -1));
  const name = readdirSync(dir).find((n) => n.startsWith(path.at(-1) ?? ""));
  if (!name) throw new Error(`no sample ${path.join("/")}`);
  return parseTask(readFileSync(join(dir, name), "utf8"), name, yaml);
}

describe("tasks", () => {
  it("reads every task sample", () => {
    const files = readdirSync(join(samples, "01-tasks"), { recursive: true })
      .map(String)
      .filter((name) => name.endsWith(".md"));
    expect(files.length).toBeGreaterThan(8);
    for (const name of files) {
      const raw = readFileSync(join(samples, "01-tasks", name), "utf8");
      const task = parseTask(raw, name, yaml);
      expect(task.id, name).toMatch(/^TASK-/i);
      expect(task.title, name).not.toBe("");
    }
  });

  it("reads every section of a full task", () => {
    const task = sample("01-tasks", "full", "task-3 ");
    expect(task.description).not.toBe("");
    expect(task.plan).not.toBe("");
    expect(task.notes).not.toBe("");
    expect(task.finalSummary).not.toBe("");
    expect(task.criteria.length).toBeGreaterThan(0);
    expect(task.labels.length).toBeGreaterThan(0);
    expect(task.ordinal).not.toBeNull();
  });

  it("tells met criteria from the others, and from the definition of done", () => {
    const mixed = sample("01-tasks", "acceptance-criteria", "task-016");
    expect(new Set(mixed.criteria.map((c) => c.checked))).toEqual(
      new Set([true, false]),
    );
    expect(mixed.done).toEqual([]);
    expect(
      sample("01-tasks", "acceptance-criteria", "task-51").done.length,
    ).toBeGreaterThan(0);
  });

  it("reads comments, whose bare fences are not frontmatter", () => {
    const task = sample("01-tasks", "comments", "task-76");
    expect(task.comments.length).toBeGreaterThan(0);
    for (const comment of task.comments) expect(comment.body).not.toBe("");
  });

  const wrap = (body: string, front = "id: TASK-1\ntitle: T") =>
    parseTask(`---\n${front}\n---\n${body}`, "x.md", yaml);

  it("reads a comment nobody signed", () => {
    const task = wrap(
      "<!-- COMMENTS:BEGIN -->\ncreated: 2026-01-02 03:04\n---\nHi\n\nthere\n---\n<!-- COMMENTS:END -->",
    );
    expect(task.comments).toEqual([
      { author: "", created: "2026-01-02 03:04", body: "Hi\n\nthere" },
    ]);
  });

  it("numbers criteria that carry no number, and reads CRLF", () => {
    const task = wrap(
      "<!-- AC:BEGIN -->\r\n- [x] one\r\n- [ ] two\r\n<!-- AC:END -->\r\n",
    );
    expect(task.criteria).toEqual([
      { index: 1, checked: true, text: "one" },
      { index: 2, checked: false, text: "two" },
    ]);
  });

  it("refuses a file that is not a task", () => {
    expect(() => parseTask("# Notes", "x.md", yaml)).toThrow("frontmatter");
    expect(() => wrap("", "title: T")).toThrow("no id");
  });
});

describe("order", () => {
  it("compares ids by number", () => {
    const ids = ["TASK-10", "TASK-9", "TASK-3.10", "TASK-3.2", "TASK-003"];
    expect(ids.sort(compareIds)).toEqual([
      "TASK-003",
      "TASK-3.2",
      "TASK-3.10",
      "TASK-9",
      "TASK-10",
    ]);
  });

  it("puts tasks with an ordinal first", () => {
    const task = (id: string, ordinal: number | null) => ({
      ...sample("01-tasks", "full", "task-3 "),
      id,
      ordinal,
    });
    const list = [
      task("TASK-1", null),
      task("TASK-3", 1000),
      task("TASK-2", 1000),
    ];
    expect(list.sort(compareTasks).map((t) => t.id)).toEqual([
      "TASK-2",
      "TASK-3",
      "TASK-1",
    ]);
  });
});

describe("config", () => {
  it("reads the project's own statuses and priorities", () => {
    const raw = readFileSync(
      join(samples, "03-config/statuses-custom-synthetic/config.yml"),
      "utf8",
    );
    const config = parseConfig(raw, yaml);
    expect(config.statuses).toEqual([
      "Backlog",
      "Ready",
      "Doing",
      "Blocked",
      "Review",
      "Shipped",
    ]);
    expect(config.priorities[0]).toBe("Critical");
    expect(config.defaultStatus).toBe("Backlog");
  });

  it("reads a config that is not valid YAML, as the CLI does", () => {
    const config = parseConfig(
      'project_name: "a" b: c\nstatuses: ["Open", "Shut"]\nlabels:\n  - "x"\n',
      yaml,
    );
    expect(config.statuses).toEqual(["Open", "Shut"]);
  });
});
