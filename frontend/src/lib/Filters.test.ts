import { mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MilestoneView,
  ProjectView,
  TaskView,
} from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";
import type { Entity } from "../../bindings/github.com/FMakareev/muster-backlog/internal/backlog/models";

/**
 * The milestone filter, asked through the panel a person actually uses.
 *
 * Milestone ids are per-project and every project starts at m-0, so the raw
 * frontmatter value cannot identify one. In the author's own registry the
 * visible projects hold 44 milestones between them and their task files name
 * only m-0..m-13 — 44 milestones offered as 14 choices, each of them filtering
 * across projects that have nothing to do with each other.
 */

vi.mock(
  "../../bindings/github.com/FMakareev/muster-backlog/internal/app",
  () => ({ BoardService: {} }),
);

const { milestones, projects, tasks } = await import("./board");
const {
  clearFilters,
  emptyFilters,
  filters,
  focusedProject,
  showFilters,
  visibleTasks,
} = await import("./ui");
const Filters = (await import("./Filters.svelte")).default;

/**
 * A task carrying only the fields the filter reads.
 *
 * Entity has thirty-odd fields and this exercises one of them; spelling out
 * the rest would bury what each case is actually about.
 */
function task(project: string, id: string, milestone: string): TaskView {
  return {
    project,
    projectName: project,
    projectColour: "",
    kind: "task",
    class: "active",
    id,
    entity: {
      ID: id,
      Title: `${project} ${id}`,
      Status: "To Do",
      Priority: "",
      Type: "",
      Labels: null,
      Milestone: milestone,
    } as Entity,
  } as TaskView;
}

/** A registered project, on the board unless it says otherwise. */
function project(path: string, hidden = false): ProjectView {
  return {
    path,
    displayPath: path,
    name: path,
    colour: "",
    ok: true,
    problem: "",
    taskCount: 0,
    draftCount: 0,
    statuses: null,
    priorities: null,
    types: null,
    layout: "standard",
    hidden,
  };
}

function milestone(
  project: string,
  id: string,
  title: string,
  total = 1,
  done = 0,
): MilestoneView {
  return { project, projectName: project, id, title, total, done };
}

function render(): { root: HTMLElement; stop: () => void } {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const component = mount(Filters, { target: root });
  return {
    root,
    stop: () => {
      unmount(component);
      root.remove();
    },
  };
}

/** The milestone chips, as a person reads them. */
function chips(root: HTMLElement): string[] {
  const heading = [...root.querySelectorAll("span")].find(
    (s) => s.textContent?.trim() === "Milestone",
  );
  const group = heading?.parentElement;
  return [...(group?.querySelectorAll("button") ?? [])].map(
    (b) => b.textContent?.trim() ?? "",
  );
}

function chip(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  const heading = [...root.querySelectorAll("span")].find(
    (s) => s.textContent?.trim() === "Milestone",
  );
  return [...(heading?.parentElement?.querySelectorAll("button") ?? [])].find(
    (b) => b.textContent?.trim() === text,
  );
}

beforeEach(() => {
  clearFilters();
  focusedProject.set("");
  showFilters.set(true);
  tasks.set([]);
  milestones.set([]);
  projects.set([project("/dev/Muster"), project("/dev/Refloft")]);
});

describe("the milestone filter", () => {
  it("offers a separate choice per project when ids collide", () => {
    tasks.set([
      task("/dev/Muster", "task-1", "m-0"),
      task("/dev/Refloft", "task-1", "m-0"),
    ]);
    milestones.set([
      milestone("/dev/Muster", "m-0", "Repository and OSS foundation"),
      milestone("/dev/Refloft", "m-0", "Прототип производительности"),
    ]);

    const { root, stop } = render();
    expect(chips(root).sort()).toEqual([
      "Repository and OSS foundation",
      "Прототип производительности",
    ]);
    stop();
  });

  it("keeps one project's milestone without keeping the other's same id", async () => {
    tasks.set([
      task("/dev/Muster", "task-1", "m-0"),
      task("/dev/Refloft", "task-1", "m-0"),
    ]);
    milestones.set([
      milestone("/dev/Muster", "m-0", "Repository and OSS foundation"),
      milestone("/dev/Refloft", "m-0", "Прототип производительности"),
    ]);

    const { root, stop } = render();
    chip(root, "Repository and OSS foundation")?.click();
    await Promise.resolve();

    expect(visibleTasks.get().map((t) => t.project)).toEqual(["/dev/Muster"]);
    stop();
  });

  it("matches a task that names its milestone by title", async () => {
    tasks.set([
      task("/dev/Muster", "task-1", "m-0"),
      task("/dev/Muster", "task-2", "Repository and OSS foundation"),
      task("/dev/Refloft", "task-1", "m-0"),
    ]);
    milestones.set([
      milestone("/dev/Muster", "m-0", "Repository and OSS foundation"),
      milestone("/dev/Refloft", "m-0", "Прототип производительности"),
    ]);

    const { root, stop } = render();
    // One choice, however the two tasks happen to spell it.
    expect(chips(root).sort()).toEqual([
      "Repository and OSS foundation",
      "Прототип производительности",
    ]);

    chip(root, "Repository and OSS foundation")?.click();
    await Promise.resolve();
    expect(
      visibleTasks
        .get()
        .map((t) => t.id)
        .sort(),
    ).toEqual(["task-1", "task-2"]);
    stop();
  });

  it("names the project when two milestones read the same", () => {
    tasks.set([
      task("/dev/Muster", "task-1", "m-4"),
      task("/dev/Refloft", "task-1", "m-9"),
    ]);
    milestones.set([
      milestone("/dev/Muster", "m-4", "Beta"),
      milestone("/dev/Refloft", "m-9", "Beta"),
    ]);

    const { root, stop } = render();
    expect(chips(root).sort()).toEqual([
      "Beta — /dev/Muster",
      "Beta — /dev/Refloft",
    ]);
    stop();
  });

  it("offers every project's milestones when none is focused", () => {
    milestones.set([
      milestone("/dev/Muster", "m-0", "Foundation"),
      milestone("/dev/Refloft", "m-0", "Canvas"),
    ]);

    const { root, stop } = render();
    expect(chips(root).sort()).toEqual(["Canvas", "Foundation"]);
    stop();
  });

  it("offers only the focused project's milestones", () => {
    milestones.set([
      milestone("/dev/Muster", "m-0", "Foundation"),
      milestone("/dev/Refloft", "m-0", "Canvas"),
    ]);
    focusedProject.set("/dev/Refloft");

    const { root, stop } = render();
    expect(chips(root)).toEqual(["Canvas"]);
    stop();
  });

  it("never offers a hidden project's milestones", () => {
    // They stay in the store because the Projects screen manages them there.
    projects.set([project("/dev/Muster"), project("/dev/Refloft", true)]);
    milestones.set([
      milestone("/dev/Muster", "m-0", "Foundation"),
      milestone("/dev/Refloft", "m-0", "Canvas"),
    ]);

    const { root, stop } = render();
    expect(chips(root)).toEqual(["Foundation"]);
    stop();
  });

  it("offers a milestone no task has been given yet", () => {
    // Nothing to scrape off a task, which is why the list cannot come from
    // the tasks: a milestone is made before the work is written.
    milestones.set([milestone("/dev/Muster", "m-0", "Not started", 0, 0)]);

    const { root, stop } = render();
    expect(chips(root)).toEqual(["Not started"]);
    stop();
  });

  it("puts what is unfinished first, and what is done last", () => {
    milestones.set([
      milestone("/dev/Muster", "m-0", "All done", 9, 9),
      milestone("/dev/Muster", "m-1", "Nothing in it yet", 0, 0),
      milestone("/dev/Muster", "m-2", "Work left", 9, 4),
    ]);

    const { root, stop } = render();
    expect(chips(root)).toEqual(["Work left", "Nothing in it yet", "All done"]);
    stop();
  });

  it("shows a milestone made while it is open, without a remount", async () => {
    milestones.set([milestone("/dev/Muster", "m-0", "Foundation")]);
    const { root, stop } = render();
    expect(chips(root)).toEqual(["Foundation"]);

    // What a refresh after creating one through the picker amounts to.
    milestones.set([
      milestone("/dev/Muster", "m-0", "Foundation"),
      milestone("/dev/Muster", "m-1", "Just made"),
    ]);
    await Promise.resolve();

    expect(chips(root).sort()).toEqual(["Foundation", "Just made"]);
    stop();
  });

  it("keeps a chosen milestone in view when the list narrows past it", async () => {
    milestones.set([
      milestone("/dev/Muster", "m-0", "Foundation"),
      milestone("/dev/Refloft", "m-0", "Canvas"),
    ]);

    const { root, stop } = render();
    chip(root, "Foundation")?.click();
    await Promise.resolve();

    focusedProject.set("/dev/Refloft");
    await Promise.resolve();

    // Otherwise the filter is still on with nothing on screen saying so, and
    // no chip left to press to turn it off.
    const kept = chip(root, "Foundation");
    expect(
      kept,
      "the chosen milestone vanished while still filtering",
    ).toBeDefined();
    expect(kept?.getAttribute("aria-pressed")).toBe("true");

    kept?.click();
    await Promise.resolve();
    expect(chips(root)).toEqual(["Canvas"]);
    stop();
  });

  it("offers a milestone it knows nothing about under its raw value", () => {
    tasks.set([task("/dev/Muster", "task-1", "m-9")]);
    milestones.set([]);

    const { root, stop } = render();
    expect(chips(root)).toEqual(["m-9"]);
    stop();
  });
});

describe("the text filter", () => {
  it("matches an id as well as a title, with or without a #", () => {
    const answer = task("/dev/Muster", "TASK-42", "");
    answer.entity.Title = "The answer";
    const other = task("/dev/Muster", "TASK-7", "");
    other.entity.Title = "Mentions 42 in words";
    tasks.set([answer, other]);

    const shown = () => visibleTasks.get().map((t) => t.id);
    filters.set({ ...emptyFilters, text: "task-42" });
    expect(shown()).toEqual(["TASK-42"]);
    filters.set({ ...emptyFilters, text: "#42" });
    expect(shown()).toEqual(["TASK-42"]);
    // Digits alone still reach a title that contains them.
    filters.set({ ...emptyFilters, text: "42" });
    expect(shown().sort()).toEqual(["TASK-42", "TASK-7"]);
    filters.set({ ...emptyFilters, text: "answer" });
    expect(shown()).toEqual(["TASK-42"]);
    filters.set({ ...emptyFilters });
  });
});
