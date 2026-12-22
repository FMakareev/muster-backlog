import { flushSync, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectView } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";

/**
 * The quick capture form on the inbox.
 *
 * One field and a project, always there. What is asserted is what the CLI is
 * handed — title and description made from free text — and what happens to
 * the text afterwards: gone after a capture, kept after a refusal.
 */

const CaptureNote = vi.fn<(where: string, edit: unknown) => Promise<unknown>>();
const StorePastedFile =
  vi.fn<(where: string, file: unknown) => Promise<unknown>>();
const SaveSettings = vi.fn<(prefs: unknown) => Promise<void>>(async () => {});
const empty = async () => [];

vi.mock(
  "../../bindings/github.com/FMakareev/muster-backlog/internal/app",
  () => ({
    BoardService: {
      CaptureNote: (where: string, edit: unknown) => CaptureNote(where, edit),
      StorePastedFile: (where: string, file: unknown) =>
        StorePastedFile(where, file),
      SaveSettings: (prefs: unknown) => SaveSettings(prefs),
      Projects: empty,
      Tasks: empty,
      Problems: empty,
      Layout: async () => ({ columns: null, conflicts: null }),
      Milestones: empty,
      Drafts: empty,
    },
  }),
);

const { drafts, projects, settings } = await import("./board");
const { focusedProject } = await import("./ui");
const Inbox = (await import("./Inbox.svelte")).default;

function project(path: string, hidden = false): ProjectView {
  return {
    path,
    displayPath: path,
    name: path.split("/").pop() ?? path,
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

function render(): { root: HTMLElement; stop: () => void } {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const component = mount(Inbox, { target: root });
  flushSync();
  return {
    root,
    stop: () => {
      unmount(component);
      root.remove();
    },
  };
}

function field(root: HTMLElement): HTMLTextAreaElement {
  return root.querySelector(
    'textarea[aria-label="Note"]',
  ) as HTMLTextAreaElement;
}

function picker(root: HTMLElement): HTMLSelectElement {
  return root.querySelector(
    'select[aria-label="Project the note goes to"]',
  ) as HTMLSelectElement;
}

function type(root: HTMLElement, text: string): void {
  const area = field(root);
  area.value = text;
  area.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

function submit(root: HTMLElement): void {
  field(root).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      ctrlKey: true,
      bubbles: true,
    }),
  );
}

const settled = () => new Promise((r) => setTimeout(r, 0));

/** Paste a file into the field. jsdom has no ClipboardEvent, so the event is
 *  a plain one carrying the two things the handler reads. */
function paste(root: HTMLElement, file: File): void {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { files: [file] },
  });
  field(root).dispatchEvent(event);
}

beforeEach(() => {
  CaptureNote.mockReset();
  StorePastedFile.mockReset();
  SaveSettings.mockClear();
  drafts.set([]);
  focusedProject.set("");
  settings.set({ ...settings.get(), lastProject: "" });
  projects.set([project("/dev/Muster"), project("/dev/Refloft")]);
});

describe("quick capture", () => {
  it("hands the CLI the first line as the title and the rest as the description", async () => {
    CaptureNote.mockResolvedValue({ ok: true, problem: null });
    const { root, stop } = render();

    type(
      root,
      "Make the inbox capture\nOne field, one project.\nNothing else.",
    );
    submit(root);
    await settled();

    expect(CaptureNote).toHaveBeenCalledTimes(1);
    const [where, edit] = CaptureNote.mock.calls[0];
    expect(where).toBe("/dev/Muster");
    expect(edit).toMatchObject({
      title: "Make the inbox capture",
      description: "One field, one project.\nNothing else.",
    });
    // The form clears for the next thought and remembers where this one went.
    expect(field(root).value).toBe("");
    expect(SaveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ lastProject: "/dev/Muster" }),
    );
    stop();
  });

  it("stores a pasted picture, writes its line into the text and sends it as a reference", async () => {
    StorePastedFile.mockResolvedValue({
      ok: true,
      ref: "assets/images/2026-09-26-image-1a2b.png",
      name: "image.png",
      kind: "image",
      problem: null,
    });
    CaptureNote.mockResolvedValue({ ok: true, problem: null });
    const { root, stop } = render();

    type(root, "The board after a drop");
    const area = field(root);
    area.setSelectionRange(area.value.length, area.value.length);
    paste(root, new File(["PNG"], "image.png", { type: "image/png" }));
    // Reading the file and storing it are both asynchronous.
    await settled();
    await settled();
    await settled();

    expect(StorePastedFile).toHaveBeenCalledTimes(1);
    const [where, pasted] = StorePastedFile.mock.calls[0];
    expect(where).toBe("/dev/Muster");
    expect(pasted).toEqual({ name: "image.png", data: btoa("PNG") });
    expect(area.value).toBe(
      "The board after a drop\n![image.png](assets/images/2026-09-26-image-1a2b.png)\n",
    );

    submit(root);
    await settled();
    expect(CaptureNote.mock.calls[0][1]).toMatchObject({
      title: "The board after a drop",
      description: "![image.png](assets/images/2026-09-26-image-1a2b.png)",
      references: ["assets/images/2026-09-26-image-1a2b.png"],
    });
    stop();
  });

  it("keeps the text when a paste cannot be stored", async () => {
    StorePastedFile.mockResolvedValue({
      ok: false,
      ref: "",
      name: "",
      kind: "",
      problem: {
        title: "image.png could not be attached",
        detail: "disk full",
      },
    });
    const { root, stop } = render();

    type(root, "A thought");
    paste(root, new File(["PNG"], "image.png", { type: "image/png" }));
    await settled();
    await settled();
    await settled();

    expect(StorePastedFile).toHaveBeenCalledTimes(1);
    expect(field(root).value).toBe("A thought");
    stop();
  });

  it("keeps the text when the write is refused", async () => {
    CaptureNote.mockResolvedValue({
      ok: false,
      problem: { title: "No CLI", detail: "backlog is not on PATH." },
    });
    const { root, stop } = render();

    type(root, "A thought worth keeping");
    submit(root);
    await settled();

    expect(field(root).value).toBe("A thought worth keeping");
    expect(SaveSettings).not.toHaveBeenCalled();
    stop();
  });

  it("captures nothing from blank text", async () => {
    const { root, stop } = render();
    type(root, "  \n\n");
    submit(root);
    await settled();
    expect(CaptureNote).not.toHaveBeenCalled();
    stop();
  });

  it("follows the focused project and lets alt+] pick another until focus moves", () => {
    const { root, stop } = render();
    expect(picker(root).value).toBe("/dev/Muster");

    focusedProject.set("/dev/Refloft");
    flushSync();
    expect(picker(root).value).toBe("/dev/Refloft");

    field(root).dispatchEvent(
      new KeyboardEvent("keydown", { key: "]", altKey: true, bubbles: true }),
    );
    flushSync();
    expect(picker(root).value).toBe("/dev/Muster");

    // A pick sticks while the focus does not move: a list reloading
    // underneath the form must not undo it.
    projects.set([project("/dev/Muster"), project("/dev/Refloft")]);
    flushSync();
    expect(picker(root).value).toBe("/dev/Muster");

    // Unfocusing and focusing the same project again is a change of focus.
    focusedProject.set("");
    flushSync();
    focusedProject.set("/dev/Refloft");
    flushSync();
    expect(picker(root).value).toBe("/dev/Refloft");
    stop();
  });

  it("starts on the project the last note went to when nothing is focused", () => {
    settings.set({ ...settings.get(), lastProject: "/dev/Refloft" });
    const { root, stop } = render();
    expect(picker(root).value).toBe("/dev/Refloft");
    stop();
  });

  it("puts the caret in the field on a bare i, but not while typing", () => {
    const { root, stop } = render();
    const area = field(root);
    expect(document.activeElement).not.toBe(area);

    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "i", bubbles: true }),
    );
    expect(document.activeElement).toBe(area);

    // Typed into a field, i is a letter: the field keeps it and nothing else
    // reacts. Dispatched from the field itself, as a real keypress would be.
    type(root, "");
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    other.dispatchEvent(
      new KeyboardEvent("keydown", { key: "i", bubbles: true }),
    );
    expect(document.activeElement).toBe(other);
    other.remove();
    stop();
  });
});
