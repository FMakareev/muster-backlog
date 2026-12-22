import { flushSync, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskView } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";

/**
 * The count in a column's header.
 *
 * It counts what the column shows, so it is asserted against the board as
 * drawn: the focused project narrows it and an empty column says 0.
 */

const empty = async () => [];

vi.mock(
  "../../bindings/github.com/FMakareev/muster-backlog/internal/app",
  () => ({
    BoardService: {
      SaveSettings: async () => {},
      Projects: empty,
      Tasks: empty,
      Problems: empty,
      Layout: async () => ({ columns: null, conflicts: null }),
      Milestones: empty,
      Drafts: empty,
    },
  }),
);

const { layout, tasks } = await import("./board");
const { focusedProject } = await import("./ui");
const Board = (await import("./Board.svelte")).default;

function task(project: string, id: string, status: string): TaskView {
  return {
    project,
    projectName: project.split("/").pop() ?? project,
    projectColour: "",
    kind: "task",
    class: "active",
    id,
    entity: { ID: id, Title: `${id} in ${status}`, Status: status },
    family: null,
  } as unknown as TaskView;
}

function render(): { root: HTMLElement; stop: () => void } {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const component = mount(Board, { target: root });
  flushSync();
  return {
    root,
    stop: () => {
      unmount(component);
      root.remove();
    },
  };
}

/** Column title → the count beside it, as the header reads. */
function counts(root: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const header of root.querySelectorAll(".wx-column-header")) {
    const title = header.querySelector(".wx-title")?.textContent?.trim() ?? "";
    out[title] = header.querySelector(".wx-count")?.textContent?.trim() ?? "";
  }
  return out;
}

beforeEach(() => {
  focusedProject.set("");
  layout.set({
    columns: [
      { name: "To Do", projects: ["/dev/Muster", "/dev/Refloft"] },
      { name: "Done", projects: ["/dev/Muster", "/dev/Refloft"] },
      { name: "In Review", projects: ["/dev/Refloft"] },
    ],
    conflicts: null,
  });
  tasks.set([
    task("/dev/Muster", "TASK-1", "To Do"),
    task("/dev/Muster", "TASK-2", "To Do"),
    task("/dev/Refloft", "TASK-1", "To Do"),
    task("/dev/Refloft", "TASK-3", "Done"),
  ]);
});

describe("column counts", () => {
  it("counts the cards each column shows, and says 0 for an empty one", () => {
    const { root, stop } = render();
    expect(counts(root)).toEqual({ "To Do": "3", Done: "1", "In Review": "0" });
    stop();
  });

  it("follows the focused project", () => {
    const { root, stop } = render();
    focusedProject.set("/dev/Muster");
    flushSync();
    expect(counts(root)).toEqual({ "To Do": "2", Done: "0", "In Review": "0" });
    stop();
  });

  it("is a bare count, never a count against a limit", () => {
    const { root, stop } = render();
    for (const value of Object.values(counts(root))) {
      expect(value).not.toContain("/");
    }
    expect(root.querySelector(".wx-over")).toBeNull();
    stop();
  });
});
