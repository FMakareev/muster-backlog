import { createRawSnippet, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../../bindings/github.com/FMakareev/muster-backlog/internal/settings/models";

/**
 * The window's keys.
 *
 * Every one of them works from anywhere, which is the whole of the argument
 * for having them and also the way they get into somebody's text. So the two
 * things asked here are the two that matter: does the key do the thing, and
 * does it keep out of a field that has the caret.
 */

const kept: Settings[] = [];

vi.mock(
  "../../bindings/github.com/FMakareev/muster-backlog/internal/app",
  () => ({
    BoardService: {
      SaveSettings: (next: Settings) => {
        kept.push(next);
        return Promise.resolve(null);
      },
      Projects: () => Promise.resolve(null),
      Tasks: () => Promise.resolve(null),
      Problems: () => Promise.resolve(null),
      Layout: () => Promise.resolve({ columns: null, conflicts: null }),
      Milestones: () => Promise.resolve(null),
      Drafts: () => Promise.resolve(null),
      AppVersion: () => Promise.resolve("test"),
      CLIVersion: () => Promise.resolve("test"),
      AgentClients: () => Promise.resolve([]),
      AgentConnections: () => Promise.resolve(null),
    },
  }),
);

const { settings } = await import("./board");
const { rollCollapsed, screen } = await import("./ui");
const Shell = (await import("./Shell.svelte")).default;

function render(): () => void {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const component = mount(Shell, {
    target: root,
    props: {
      children: createRawSnippet(() => ({ render: () => "<div></div>" })),
    },
  });
  return () => {
    unmount(component);
    root.remove();
  };
}

/** A key pressed at the window, from wherever `target` is. */
function press(key: string, target: EventTarget = window): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
}

beforeEach(() => {
  kept.length = 0;
  screen.set("board");
  settings.set({ ...settings.get(), rollCollapsed: false });
});

describe("[", () => {
  it("folds the roll down and opens it again", async () => {
    const stop = render();

    press("[");
    await Promise.resolve();
    expect(rollCollapsed.get()).toBe(true);

    press("[");
    await Promise.resolve();
    expect(rollCollapsed.get()).toBe(false);

    expect(kept.map((s) => s.rollCollapsed)).toEqual([true, false]);
    stop();
  });

  it("is left alone while a field has the caret", async () => {
    const stop = render();
    const field = document.createElement("textarea");
    document.body.appendChild(field);

    press("[", field);
    await Promise.resolve();

    // A bracket typed into a note is a bracket, not a command.
    expect(rollCollapsed.get()).toBe(false);
    expect(kept).toHaveLength(0);
    field.remove();
    stop();
  });
});
