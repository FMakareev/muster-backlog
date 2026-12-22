import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Cli } from "../src/cli";
import type { Task } from "../src/parse";
import { authors, candidates, offer, put } from "../src/people";

const task = (...assignee: string[]) => ({ assignee }) as Task;

describe("who can be given a task", () => {
  it("takes one email for one person, and leaves bots out", () => {
    const log = [
      "Ann\ta@x",
      "Bob\tb@x",
      "Bob\tb@x",
      "Bob\tb@x",
      "Ann Lee\tA@x",
      "Ann Lee\ta@x",
      "Ann Lee\told@x",
      "Lee, Кирилл\tk@x",
      "github-actions[bot]\t1+github-actions[bot]@users.noreply.github.com",
      "",
    ].join("\n");
    expect(authors(log)).toEqual(["@Ann Lee", "@Bob", "@Lee Кирилл"]);
  });

  it("puts assignees in use first, in the spelling they have", () => {
    const tasks = [
      task("bob"),
      task("@claude"),
      task("@claude", "bob"),
      task(),
    ];
    expect(candidates([...tasks, task("@claude")], ["@Ann", "@Bob"])).toEqual([
      "@claude",
      "bob",
      "@Ann",
    ]);
  });

  it("offers everyone until something is typed", () => {
    const all = ["@ann", "@bob", "@claude"];
    expect(offer(all, "", 0, "")).toEqual(all);
    expect(offer(all, "@bob", 4, "@bob")).toEqual(["@bob", "@ann", "@claude"]);
    expect(offer(all, "CL", 2, "")).toEqual(["@claude"]);
    expect(offer(all, "@zed", 4, "")).toEqual([]);
  });

  it("offers nobody first in an emptied field", () => {
    expect(offer(["@ann"], "", 0, "@ann")).toEqual(["", "@ann"]);
    expect(put("", 0, "")).toBe("");
  });

  it("works on the name the caret is in", () => {
    const all = ["@ann", "@bob", "@claude"];
    expect(offer(all, "@ann, ", 6, "@ann")).toEqual(["@bob", "@claude"]);
    expect(put("@ann, cl", 8, "@claude")).toBe("@ann, @claude");
    expect(put("an, @bob", 1, "@ann")).toBe("@ann, @bob");
    expect(put("@ann", 4, "@bob")).toBe("@bob");
  });

  it("reads real repositories, and shrugs where there is none", async () => {
    const root = mkdtempSync(join(tmpdir(), "muster-people-"));
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
    const cli = new Cli("");
    try {
      expect(await cli.commitAuthors(root)).toBe("");
      git("init");
      expect(await cli.commitAuthors(root)).toBe("");
      git(
        ...["-c", "user.name=Анна", "-c", "user.email=a@x"],
        ...["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"],
        ...["commit", "--allow-empty", "-m", "x"],
      );
      expect(authors(await cli.commitAuthors(root))).toEqual(["@Анна"]);
      expect(await cli.commitAuthors(join(root, "missing"))).toBe("");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
