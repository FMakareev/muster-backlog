<script lang="ts">
  import { tick, untrack } from "svelte";
  import { BoardService } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app";
  import type {
    DraftView,
    WriteResult,
  } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app/models";
  import { assetName, assetRefs } from "./assets";
  import type { Attachment } from "./attach";
  import AttachBar from "./AttachBar.svelte";
  import { drafts, projects, refresh } from "./board";
  import { projectColour } from "./colour";
  import Markdown from "./Markdown.svelte";
  import MilestonePicker from "./MilestonePicker.svelte";
  import { notify } from "./notices";
  import { splitNote, TITLE_LIMIT } from "./notes";
  import {
    defaultProject,
    focusedProject,
    openTask,
    rememberProject,
  } from "./ui";

  /**
   * The inbox.
   *
   * Backlog.md keeps drafts off the board, which is what makes capture cheap
   * and also what makes an unread drafts folder the new pile nobody looks at.
   * This is where the pile is emptied: promote a note, rewrite it, send it to
   * another project, or discard it.
   *
   * Oldest first, and every note says how long it has been waiting, because a
   * growing inbox is only a problem you can act on if you can see it grow.
   */

  let editing = $state("");
  let confirming = $state("");
  let busy = $state("");

  let title = $state("");
  let description = $state("");
  let labels = $state("");
  let assignee = $state("");
  let priority = $state("");
  let type = $state("");
  let milestone = $state("");
  let criteria = $state("");
  let target = $state("");
  // What the note already points at, carried across a rewrite untouched:
  // the rewrite is a new capture, and a file dropped on the way would be a
  // file lost silently.
  let references: string[] = $state([]);
  let editAttachments: Attachment[] = $state([]);
  let editField: HTMLTextAreaElement | undefined = $state();
  const keptFiles = $derived(
    references.length === 0
      ? ""
      : references.length === 1
        ? " and the file it points at"
        : ` and the ${references.length} files it points at`,
  );

  // The target project's own configuration, since priorities and types are
  // per-project and a fixed list would be wrong the first time one changed.
  const config = $derived($projects.find((p) => p.path === target));

  const healthy = $derived($projects.filter((p) => p.ok && !p.hidden));
  const shown = $derived(
    $focusedProject
      ? $drafts.filter((d) => d.project === $focusedProject)
      : $drafts,
  );

  const key = (draft: DraftView) => draft.project + " " + draft.id;

  /**
   * Quick capture.
   *
   * The New task form can make a note, but it asks for a title and a body and
   * a thought does not arrive in two parts. This is one field and a project,
   * always there above the pile: the first line becomes the title, because
   * Backlog.md captures a note by its title and refuses one without, and the
   * rest is the description. The full form stays for a note that already
   * knows its priority or milestone.
   */
  let text = $state("");
  let captureProject = $state("");
  let capturing = $state(false);
  let captureField: HTMLTextAreaElement | undefined = $state();
  // Files attached to the note being written, sent out as its references.
  let attachments: Attachment[] = $state([]);

  const split = $derived(splitNote(text));

  // The project follows what is being looked at: focus a project in the roll
  // and the next note goes there. Between changes of focus a pick made with
  // alt+[ ] sticks, so the effect acts on the change rather than the state,
  // and a project list reloading underneath does not undo the pick either.
  let seenFocus = "";
  $effect(() => {
    const focused = $focusedProject;
    const usable = (path: string) =>
      path !== "" && healthy.some((p) => p.path === path);
    untrack(() => {
      if (focused !== seenFocus) {
        seenFocus = focused;
        if (usable(focused)) captureProject = focused;
      }
      if (!usable(captureProject)) captureProject = defaultProject();
    });
  });

  function cycleProject(by: number): void {
    if (healthy.length < 2) return;
    const at = healthy.findIndex((p) => p.path === captureProject);
    const next = (at + by + healthy.length) % healthy.length;
    captureProject = healthy[next].path;
  }

  async function capture(): Promise<void> {
    if (!captureProject || !split.title || capturing) return;
    capturing = true;
    const result = await BoardService.CaptureNote(captureProject, {
      title: split.title,
      description: split.description,
      labels: [],
      assignee: "",
      priority: "",
      type: "",
      milestone: "",
      acceptanceCriteria: [],
      references: attachments.map((a) => a.ref),
      project: "",
    });
    capturing = false;

    if (!result.ok) {
      // The text stays as typed: what the CLI objected to can be fixed
      // without typing the thought again.
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : "The note could not be captured.",
      );
      return;
    }

    await refresh();
    const name =
      healthy.find((p) => p.path === captureProject)?.name ?? "the inbox";
    notify(`Captured into ${name}.`, 3000);
    await rememberProject(captureProject);
    text = "";
    attachments = [];
    captureField?.focus();
  }

  /** A file was attached: the field takes the text with its line in it. */
  function placeInCapture(value: string, caret: number): void {
    text = value;
    void tick().then(() => captureField?.setSelectionRange(caret, caret));
  }

  function placeInEdit(value: string, caret: number): void {
    description = value;
    void tick().then(() => editField?.setSelectionRange(caret, caret));
  }

  /** Open a file the note points at, outside the window. */
  async function openAsset(draft: DraftView, ref: string): Promise<void> {
    const result = await BoardService.OpenAsset(draft.project, ref);
    if (!result.ok) {
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : `${ref} could not be opened.`,
      );
    }
  }

  /** Keys in the field and the picker: alt+[ ] change project, ctrl+enter
   *  submits, and nothing typed reaches the screen shortcuts. */
  function onCaptureKeydown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.altKey && (event.key === "[" || event.key === "]")) {
      event.preventDefault();
      cycleProject(event.key === "]" ? 1 : -1);
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void capture();
    }
  }

  /**
   * A bare `i` while already in the inbox puts the caret into the field.
   *
   * The Shell gives the same key to this screen, so from anywhere else `i`
   * arrives here, and pressed once more it starts a note. Ignored while any
   * field has focus, since then it is a letter.
   */
  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key.toLowerCase() !== "i") return;
    const target = event.target as HTMLElement | null;
    if (
      target?.isContentEditable ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return;
    }
    event.preventDefault();
    captureField?.focus();
  }

  /** How long a note has waited, in words rather than a bare number. */
  function waited(days: number): string {
    if (days < 0) return "no date";
    if (days === 0) return "today";
    if (days === 1) return "1 day";
    return `${days} days`;
  }

  function startEditing(draft: DraftView): void {
    editing = key(draft);
    confirming = "";
    title = draft.entity.Title;
    description = draft.entity.Sections?.description ?? "";
    labels = (draft.entity.Labels ?? []).join(", ");
    assignee = (draft.entity.Assignee ?? []).join(", ");
    priority = draft.entity.Priority ?? "";
    type = draft.entity.Type ?? "";
    milestone = draft.entity.Milestone ?? "";
    criteria = (draft.entity.AcceptanceCriteria ?? [])
      .map((c) => c.Text)
      .join("\n");
    target = draft.project;
    references = draft.entity.References ?? [];
    editAttachments = [];
  }

  async function run(
    draft: DraftView,
    failure: string,
    action: () => Promise<WriteResult>,
  ): Promise<void> {
    busy = key(draft);
    const result = await action();
    busy = "";
    if (!result.ok) {
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : failure,
      );
      return;
    }
    await refresh();
  }

  /**
   * Promote, and open what it became.
   *
   * A promoted note is an ordinary task and the panel edits those completely,
   * so this is the other half of working on a draft: the alternative is
   * promoting it and then going to look for it on the board.
   */
  async function promote(draft: DraftView): Promise<void> {
    busy = key(draft);
    const result = await BoardService.PromoteDraft(draft.project, draft.id);
    busy = "";
    if (!result.ok) {
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : "The draft could not be promoted.",
      );
      return;
    }
    await refresh();
    if (result.taskId) {
      openTask({
        project: draft.project,
        kind: "task",
        class: "active",
        id: result.taskId,
      });
    }
  }

  const discard = (draft: DraftView) => {
    confirming = "";
    return run(draft, "The draft could not be discarded", () =>
      BoardService.DiscardDraft(draft.project, draft.id),
    );
  };

  async function saveEdit(draft: DraftView): Promise<void> {
    await run(draft, "The draft could not be rewritten", () =>
      BoardService.ReviseDraft(draft.project, draft.id, {
        title,
        description,
        labels: labels
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean),
        assignee,
        priority,
        type,
        milestone,
        acceptanceCriteria: criteria
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        references: [...references, ...editAttachments.map((a) => a.ref)],
        project: target,
      }),
    );
    editing = "";
  }

  const label =
    "text-micro font-medium uppercase tracking-[0.14em] text-chalk-faint";
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
  <div
    class="flex shrink-0 items-baseline gap-3 border-b border-rule px-3 py-1.5"
  >
    <span class="font-mono text-data tabular-nums text-chalk-faint">
      {shown.length}
      {shown.length === 1 ? "draft" : "drafts"} waiting
    </span>
    {#if shown.length > 0 && shown[0].waitingDays > 0}
      <span class="font-mono text-data text-chalk-faint">
        · the oldest for {waited(shown[0].waitingDays)}
      </span>
    {/if}
  </div>

  <form
    class="flex shrink-0 flex-col gap-2 border-b border-rule bg-ink-sunken px-3 py-2"
    aria-label="Capture a note"
    onsubmit={(e) => {
      e.preventDefault();
      void capture();
    }}
  >
    <div class="flex items-baseline gap-3">
      <span class={label}>Capture</span>
      <kbd
        class="rounded-[2px] border border-rule px-1 font-mono text-micro text-chalk-dim"
        title="Press i in the inbox to start a note"
      >
        i
      </kbd>
      <span class="ml-auto flex items-center gap-2">
        {#if healthy.length > 1}
          <kbd class="font-mono text-micro text-chalk-faint">alt+[ ]</kbd>
        {/if}
        <select
          aria-label="Project the note goes to"
          bind:value={captureProject}
          disabled={capturing}
          onkeydown={onCaptureKeydown}
        >
          {#each healthy as p (p.path)}
            <option value={p.path}>{p.name}</option>
          {/each}
        </select>
      </span>
    </div>
    <textarea
      bind:this={captureField}
      class="min-h-16 w-full max-w-3xl font-mono"
      bind:value={text}
      disabled={capturing}
      onkeydown={onCaptureKeydown}
      aria-label="Note"
      placeholder="The first line is the title, the rest is the description"
    ></textarea>
    <AttachBar
      field={captureField}
      project={captureProject}
      disabled={capturing}
      bind:attachments
      onInsert={placeInCapture}
    />
    <div class="flex items-baseline gap-3">
      <span class="font-mono text-micro text-chalk-faint">
        {#if split.cut}
          the first line is longer than {TITLE_LIMIT} characters, so the title is
          cut and the whole text is kept as the description
        {:else}
          ctrl+enter to capture
        {/if}
      </span>
      <button
        type="submit"
        class="ml-auto rounded-sm border border-rule bg-ink px-3 py-1 text-body text-chalk
               disabled:opacity-50"
        disabled={capturing || !split.title || !captureProject}
      >
        {capturing ? "Capturing…" : "Capture"}
      </button>
    </div>
  </form>

  {#if shown.length === 0}
    <p class="px-3 py-3 text-body text-chalk-faint">
      {$drafts.length === 0
        ? "Nothing waiting. Notes captured into any project land here."
        : "Nothing waiting in this project."}
    </p>
  {/if}

  <ul class="flex flex-col">
    {#each shown as item (key(item))}
      {@const colour = projectColour(item.project, item.projectColour)}
      {@const open = editing === key(item)}
      <li class="flex flex-col gap-1.5 border-b border-rule px-3 py-2">
        <div class="flex items-baseline gap-2">
          <span
            class="h-2 w-2 shrink-0 self-center rounded-[1px]"
            style="background-color: {colour}"
            title={item.projectName}
          ></span>
          <span class="shrink-0 font-mono text-data text-chalk-faint">
            {item.projectName}
          </span>
          <span class="shrink-0 font-mono text-micro text-chalk-faint">
            {item.id}
          </span>
          <button
            type="button"
            class="min-w-0 flex-1 truncate text-left text-body text-chalk
                   hover:underline decoration-chalk-faint underline-offset-4"
            title="Read the whole note"
            onclick={() =>
              openTask({
                project: item.project,
                kind: item.kind,
                class: item.class,
                id: item.id,
              })}
          >
            {item.entity.Title}
          </button>
          <span
            class="shrink-0 font-mono text-data tabular-nums
                   {item.waitingDays >= 30 ? 'text-chalk' : 'text-chalk-faint'}"
            title="Waiting {item.waitingDays < 0
              ? 'since a date the file does not record'
              : `${item.waitingDays} days`}"
          >
            {waited(item.waitingDays)}
          </span>
        </div>

        {#if !open}
          {#if item.entity.Sections?.description?.trim()}
            <div class="max-w-3xl text-body text-chalk-dim">
              <Markdown
                source={item.entity.Sections.description}
                project={item.project}
              />
            </div>
          {/if}

          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {#each item.entity.Labels ?? [] as tag (tag)}
              <span
                class="rounded-[2px] bg-ink-sunken px-1 text-micro text-chalk-dim"
              >
                {tag}
              </span>
            {/each}
            {#each assetRefs(item.entity.References) as ref (ref)}
              <button
                type="button"
                class="font-mono text-micro text-chalk-dim hover:text-chalk"
                title="Open {ref} outside the window"
                onclick={() => openAsset(item, ref)}
              >
                {assetName(ref)}
              </button>
            {/each}
            <span class="ml-auto flex shrink-0 items-baseline gap-3">
              <button
                type="button"
                class="min-h-6 font-mono text-data text-chalk hover:underline"
                disabled={busy === key(item)}
                onclick={() => promote(item)}
              >
                promote
              </button>
              <button
                type="button"
                class="min-h-6 font-mono text-data text-chalk-faint hover:text-chalk"
                disabled={busy === key(item)}
                onclick={() => startEditing(item)}
              >
                edit or move
              </button>
              {#if confirming === key(item)}
                <button
                  type="button"
                  class="min-h-6 font-mono text-data text-chalk hover:underline"
                  onclick={() => discard(item)}
                >
                  discard, really
                </button>
                <button
                  type="button"
                  class="min-h-6 font-mono text-data text-chalk-faint hover:text-chalk"
                  onclick={() => (confirming = "")}
                >
                  keep
                </button>
              {:else}
                <button
                  type="button"
                  class="min-h-6 font-mono text-data text-chalk-faint hover:text-chalk"
                  disabled={busy === key(item)}
                  onclick={() => (confirming = key(item))}
                >
                  discard
                </button>
              {/if}
            </span>
          </div>
        {:else}
          <div class="flex max-w-3xl flex-col gap-2">
            <label class="flex flex-col gap-1">
              <span class={label}>Title</span>
              <input
                class="w-full"
                bind:value={title}
                aria-label="Draft title"
              />
            </label>
            <label class="flex flex-col gap-1">
              <span class={label}>Description</span>
              <textarea
                bind:this={editField}
                class="min-h-24 w-full font-mono"
                bind:value={description}
                aria-label="Draft description"></textarea>
            </label>
            <AttachBar
              field={editField}
              project={target}
              disabled={busy === key(item)}
              bind:attachments={editAttachments}
              onInsert={placeInEdit}
            />
            <div class="flex flex-wrap gap-3">
              <label class="flex flex-col gap-1">
                <span class={label}>Labels</span>
                <input
                  class="w-56"
                  bind:value={labels}
                  aria-label="Draft labels"
                  placeholder="comma separated"
                />
              </label>
              <label class="flex flex-col gap-1">
                <span class={label}>Assignee</span>
                <input
                  class="w-40"
                  bind:value={assignee}
                  aria-label="Draft assignee"
                />
              </label>
              <label class="flex flex-col gap-1">
                <span class={label}>Priority</span>
                <select bind:value={priority} aria-label="Draft priority">
                  <option value="">none</option>
                  {#each config?.priorities ?? [] as value (value)}
                    <option {value}>{value}</option>
                  {/each}
                </select>
              </label>
              <label class="flex flex-col gap-1">
                <span class={label}>Type</span>
                <select bind:value={type} aria-label="Draft type">
                  <option value="">none</option>
                  {#each config?.types ?? [] as value (value)}
                    <option {value}>{value}</option>
                  {/each}
                </select>
              </label>
              <MilestonePicker
                project={target}
                value={milestone}
                label="Draft milestone"
                onChange={(next) => (milestone = next)}
              />
              <label class="flex flex-col gap-1">
                <span class={label}>Project</span>
                <select bind:value={target} aria-label="Project for this draft">
                  {#each healthy as project (project.path)}
                    <option value={project.path}>{project.name}</option>
                  {/each}
                </select>
              </label>
            </div>

            <label class="flex flex-col gap-1">
              <span class={label}>Acceptance criteria — one per line</span>
              <textarea
                class="min-h-16 w-full font-mono"
                bind:value={criteria}
                aria-label="Draft acceptance criteria"></textarea>
            </label>

            <p class="text-body text-chalk-faint">
              Backlog.md has no way to edit a draft, so this captures a new note
              and discards this one. The rewritten note is captured now, so its
              wait starts again from today. A note keeps everything above{keptFiles};
              only a status is out of reach, because a draft's status is Draft.
            </p>

            <div class="flex items-baseline gap-3">
              <button
                type="button"
                class="border-b border-chalk-faint text-body text-chalk hover:border-chalk"
                disabled={busy === key(item) || !title.trim()}
                onclick={() => saveEdit(item)}
              >
                {busy === key(item) ? "Saving" : "Save as a new note"}
              </button>
              <button
                type="button"
                class="font-mono text-data text-chalk-faint hover:text-chalk"
                onclick={() => (editing = "")}
              >
                cancel
              </button>
            </div>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</div>
