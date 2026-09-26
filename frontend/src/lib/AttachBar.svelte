<script lang="ts">
  import { tick } from "svelte";
  import { Dialogs, Events } from "@wailsio/runtime";
  import { BoardService } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app";
  import type { AssetResult } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";
  import {
    encode,
    insertSnippet,
    pastedFiles,
    pastedName,
    snippet,
    type Attachment,
  } from "./attach";
  import { notify } from "./notices";

  /**
   * Attaching files to a text field.
   *
   * Sits under a textarea and gives it three ways to take a file: a paste,
   * a drop from the desktop, and a button that opens the file dialog. Each
   * file is copied under the project's assets folder by the backend, a
   * Markdown line for it goes into the text at the caret, and the reference
   * is kept in the list the form sends out with the note. The text is the
   * form's, so the new value is handed back rather than written here.
   */

  interface Props {
    /** The textarea the files go into. Given once it is mounted. */
    field: HTMLTextAreaElement | undefined;
    /** The project whose assets folder takes the files. */
    project: string;
    disabled?: boolean;
    /** Every file attached so far, in order. The form clears it on capture. */
    attachments: Attachment[];
    /** The text with the snippet in it, and where the caret should go. */
    onInsert: (value: string, caret: number) => void;
  }
  let {
    field,
    project,
    disabled = false,
    attachments = $bindable(),
    onInsert,
  }: Props = $props();

  /** Names of files being copied right now. */
  let pending: string[] = $state([]);

  const busy = $derived(disabled || pending.length > 0);

  /** Event the backend publishes when files land on the window, and what it
   *  carries. Mirrors app.EventFilesDropped and app.FilesDropped; the type is
   *  spelled here because no bound method takes it, so the generator does
   *  not emit it. */
  const FILES_DROPPED = "muster:files:dropped";
  interface FilesDropped {
    files: string[] | null;
    target: string;
  }

  $effect(() => {
    const area = field;
    if (!area) return;

    // The Wails runtime reports a drop against the element carrying this
    // attribute, by id; without an id there is nothing to report against.
    if (!area.id) area.id = `attach-${Math.random().toString(36).slice(2, 8)}`;
    area.setAttribute("data-file-drop-target", "");

    const onPaste = (event: ClipboardEvent) => {
      const files = pastedFiles(event);
      if (files.length === 0) return;
      event.preventDefault();
      void attachPasted(files);
    };
    area.addEventListener("paste", onPaste);

    const off = Events.On(FILES_DROPPED, (event: { data: FilesDropped }) => {
      const drop = event.data;
      if (!drop || drop.target !== area.id) return;
      void attachPaths(drop.files ?? []);
    });

    return () => {
      area.removeEventListener("paste", onPaste);
      area.removeAttribute("data-file-drop-target");
      off();
    };
  });

  async function attachPasted(files: File[]): Promise<void> {
    for (const file of files) {
      const name = pastedName(file);
      await attach(name, async () =>
        BoardService.StorePastedFile(project, {
          name,
          data: await encode(file),
        }),
      );
    }
  }

  async function attachPaths(paths: string[]): Promise<void> {
    for (const path of paths) {
      const name = path.slice(path.lastIndexOf("/") + 1);
      await attach(name, () => BoardService.StoreFile(project, path));
    }
  }

  async function pick(): Promise<void> {
    let paths: string[];
    try {
      paths = await Dialogs.OpenFile({
        Title: "Attach files",
        AllowsMultipleSelection: true,
      });
    } catch (error) {
      notify(`The file dialog could not be opened: ${String(error)}`);
      return;
    }
    await attachPaths(paths ?? []);
  }

  /** Copy one file, then put its line into the text. */
  async function attach(
    name: string,
    store: () => Promise<AssetResult>,
  ): Promise<void> {
    if (!project) {
      notify("Pick a project before attaching a file.");
      return;
    }
    pending = [...pending, name];
    let result: AssetResult;
    try {
      result = await store();
    } catch (error) {
      result = {
        ok: false,
        ref: "",
        name,
        kind: "",
        problem: {
          kind: "file",
          title: `${name} could not be attached`,
          detail: String(error),
          path: project,
        },
      } as AssetResult;
    }
    pending = pending.filter((p) => p !== name);

    if (!result.ok) {
      // The text stays as typed; only the file is missing, and the reason
      // says why.
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : `${name} could not be attached.`,
      );
      return;
    }

    const attachment: Attachment = {
      ref: result.ref,
      name: result.name || name,
      kind: result.kind,
    };
    attachments = [...attachments, attachment];

    const area = field;
    const value = area?.value ?? "";
    const start = area?.selectionStart ?? value.length;
    const end = area?.selectionEnd ?? start;
    const next = insertSnippet(value, start, end, snippet(attachment));
    onInsert(next.value, next.caret);
    await tick();
    if (area) {
      area.setSelectionRange(next.caret, next.caret);
      area.focus();
    }
  }
</script>

<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
  <button
    type="button"
    class="font-mono text-data text-chalk-faint hover:text-chalk disabled:opacity-50"
    disabled={busy || !project}
    onclick={() => void pick()}
  >
    attach a file…
  </button>
  <span class="font-mono text-micro text-chalk-faint">
    or paste or drop one into the text
  </span>
  {#each pending as name (name)}
    <span class="font-mono text-micro text-chalk-dim">attaching {name}…</span>
  {/each}
  {#each attachments as attachment (attachment.ref)}
    <span
      class="rounded-[2px] bg-ink-sunken px-1 font-mono text-micro text-chalk-dim"
      title={attachment.ref}
    >
      {attachment.kind === "image" ? "image" : attachment.kind}
      · {attachment.name}
    </span>
  {/each}
</div>
