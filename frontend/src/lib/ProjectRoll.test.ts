import { mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ProjectEdit,
  ProjectView,
} from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";
import type { Settings } from "../../bindings/github.com/FMakareev/muster-backlog/internal/settings/models";

/**
 * The roll is where a person stands when they want a project off the board,
 * so this asks the rendered thing rather than the code behind it: is the
 * control there, does it say which project it acts on, and is there a way
 * back once the project has gone.
 *
 * Hiding shipped two days before it was asked for again by the person who
 * had it. The feature was never the problem; being unable to reach it was.
 *
 * The same question is put to the rail the roll folds down to, because the
 * rail is the roll for as long as it is collapsed: a project nobody can focus
 * or unfocus from there is a board narrowed by something nobody can see.
 */

const saved: { path: string; edit: ProjectEdit }[] = [];
const kept: Settings[] = [];

vi.mock(
  "../../bindings/github.com/FMakareev/muster-backlog/internal/app",
  () => ({
    BoardService: {
      SaveProject: (path: string, edit: ProjectEdit) => {
        saved.push({ path, edit });
        return Promise.resolve({ ok: true, problem: null });
      },
      SaveSettings: (next: Settings) => {
        kept.push(next);
        return Promise.resolve(null);
      },
      // refresh() runs after every write. It is answered with nothing, which
      // is what makes the store keep whatever the test seeded.
      Projects: () => Promise.resolve(null),
      Tasks: () => Promise.resolve(null),
      Problems: () => Promise.resolve(null),
      Layout: () => Promise.resolve({ columns: null, conflicts: null }),
      Milestones: () => Promise.resolve(null),
      Drafts: () => Promise.resolve(null),
    },
  }),
);

const { projects, settings } = await import("./board");
const { focusedProject, rollCollapsed } = await import("./ui");
const ProjectRoll = (await import("./ProjectRoll.svelte")).default;

function project(name: string, hidden = false): ProjectView {
  return {
    path: `/dev/${name}`,
    displayPath: `~/dev/${name}`,
    name,
    colour: "",
    ok: true,
    problem: "",
    taskCount: 3,
    draftCount: 0,
    statuses: ["To Do"],
    priorities: null,
    types: null,
    layout: "standard",
    hidden,
  };
}

function render(): { root: HTMLElement; stop: () => void } {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const component = mount(ProjectRoll, { target: root });
  return {
    root,
    stop: () => {
      unmount(component);
      root.remove();
    },
  };
}

function byLabel(root: HTMLElement, label: string): HTMLButtonElement | null {
  return root.querySelector(`button[aria-label="${label}"]`);
}

/** Collapse or open the roll the way the preference does, without the write. */
function collapse(yes: boolean): void {
  settings.set({ ...settings.get(), rollCollapsed: yes });
}

beforeEach(() => {
  saved.length = 0;
  kept.length = 0;
  projects.set([]);
  focusedProject.set("");
  collapse(false);
});

describe("the project roll", () => {
  it("offers to hide each project it lists, by name", () => {
    projects.set([project("Muster"), project("Treeline")]);
    const { root, stop } = render();

    for (const name of ["Muster", "Treeline"]) {
      const button = byLabel(root, `Hide ${name} from the board`);
      expect(button, `no hide control for ${name}`).not.toBeNull();
      // Reachable without a mouse: a control only a pointer can find is the
      // same as no control for anyone driving this from the keyboard.
      expect(button?.disabled).toBe(false);
      expect(button?.tagName).toBe("BUTTON");
    }
    stop();
  });

  it("hides the project the control names, and nothing else", async () => {
    projects.set([project("Muster"), project("Treeline")]);
    const { root, stop } = render();

    byLabel(root, "Hide Treeline from the board")?.click();
    await Promise.resolve();

    expect(saved).toHaveLength(1);
    expect(saved[0].path).toBe("/dev/Treeline");
    expect(saved[0].edit.hidden).toBe(true);
    // The rest of the entry goes back as it stood: the registry rewrites the
    // whole thing, so a field this control forgets is a field it erases.
    expect(saved[0].edit.name).toBe("Treeline");
    stop();
  });

  it("lets go of a project it is focused on before hiding it", async () => {
    projects.set([project("Muster")]);
    focusedProject.set("/dev/Muster");
    const { root, stop } = render();

    byLabel(root, "Hide Muster from the board")?.click();
    await Promise.resolve();

    // Otherwise the board narrows to a project that is no longer on it, and
    // shows nothing at all without saying why.
    expect(focusedProject.get()).toBe("");
    stop();
  });

  it("counts what has been put away and offers it back", async () => {
    projects.set([project("Muster"), project("Treeline", true)]);
    const { root, stop } = render();

    expect(root.textContent).toContain("Muster");
    expect(root.textContent).not.toContain("Treeline");
    expect(root.textContent).toContain("hidden");

    const opener = byLabel(root, "List the projects that are hidden");
    expect(opener, "the roll never says anything is hidden").not.toBeNull();
    opener?.click();
    await Promise.resolve();

    const back = byLabel(root, "Show Treeline on the board");
    expect(back, "no way back from the roll").not.toBeNull();
    back?.click();
    await Promise.resolve();

    expect(saved).toHaveLength(1);
    expect(saved[0].path).toBe("/dev/Treeline");
    expect(saved[0].edit.hidden).toBe(false);
    stop();
  });

  it("says nothing about hidden projects when there are none", () => {
    projects.set([project("Muster")]);
    const { root, stop } = render();
    expect(byLabel(root, "List the projects that are hidden")).toBeNull();
    stop();
  });
});

describe("the rail the roll folds down to", () => {
  it("is what the toggle asks for, and remembers it", async () => {
    projects.set([project("Muster")]);
    const { root, stop } = render();

    const toggle = byLabel(root, "Fold the project roll down to a rail");
    expect(toggle, "the roll cannot be folded").not.toBeNull();
    toggle?.click();
    await Promise.resolve();

    // Written to the preferences rather than held in the window: someone who
    // wants the width back wants it back tomorrow too.
    expect(kept).toHaveLength(1);
    expect(kept[0].rollCollapsed).toBe(true);
    expect(rollCollapsed.get()).toBe(true);

    const back = byLabel(root, "Show the project roll");
    expect(back, "the rail cannot be opened again").not.toBeNull();
    back?.click();
    await Promise.resolve();

    expect(kept[1].rollCollapsed).toBe(false);
    expect(rollCollapsed.get()).toBe(false);
    stop();
  });

  it("still carries every project it was showing", () => {
    collapse(true);
    projects.set([
      project("Muster"),
      project("Treeline"),
      project("Ember", true),
    ]);
    const { root, stop } = render();

    for (const name of ["Muster", "Treeline"]) {
      const mark = byLabel(root, name);
      expect(mark, `${name} is not on the rail`).not.toBeNull();
      expect(mark?.tagName).toBe("BUTTON");
      // The name and the count still have to be said somewhere.
      expect(mark?.title).toContain(name);
      expect(mark?.title).toContain("3");
    }
    // Hidden means off the board, on the rail as much as in the roll.
    expect(byLabel(root, "Ember")).toBeNull();
    stop();
  });

  it("focuses a project and gives the focus back", async () => {
    collapse(true);
    projects.set([project("Muster"), project("Treeline")]);
    const { root, stop } = render();

    byLabel(root, "Treeline")?.click();
    await Promise.resolve();
    expect(focusedProject.get()).toBe("/dev/Treeline");
    expect(byLabel(root, "Treeline")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    // Which one is focused has to be legible without the names: the board is
    // narrowed and the rail is all there is to say so.
    expect(byLabel(root, "Muster")?.getAttribute("aria-pressed")).toBe("false");

    byLabel(root, "Treeline")?.click();
    await Promise.resolve();
    expect(focusedProject.get()).toBe("");
    stop();
  });
});
