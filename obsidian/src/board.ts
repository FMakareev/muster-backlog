import { ItemView, Notice, setIcon, type WorkspaceLeaf } from "obsidian";
import { NewTaskModal, TaskModal } from "./task";
import {
  columnsOf,
  matches,
  milestoneTitle,
  type Column,
  type Filter,
  type Project,
} from "./project";
import type { Task } from "./parse";
import type { Store } from "./store";

export const BOARD_VIEW = "muster-backlog-board";

/** More cards than this in one column are behind a button: Done only grows. */
const COLUMN_LIMIT = 50;

export function report(error: unknown): void {
  new Notice(error instanceof Error ? error.message : String(error), 8000);
}

export class BoardView extends ItemView {
  private filter: Filter = { text: "", milestone: "" };
  private expanded = new Set<string>();
  private dragged: string | null = null;
  private stale = false;
  private stop: (() => void) | undefined;
  private body!: HTMLElement;
  private bar!: HTMLElement;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly store: Store,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return BOARD_VIEW;
  }

  getDisplayText(): string {
    return "Backlog";
  }

  getIcon(): string {
    return "square-kanban";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("muster-backlog");
    this.bar = this.contentEl.createDiv({ cls: "muster-bar" });
    this.body = this.contentEl.createDiv({ cls: "muster-body" });
    this.stop = this.store.subscribe(() => this.refresh());
    this.refresh();
  }

  async onClose(): Promise<void> {
    this.stop?.();
  }

  private refresh(): void {
    // Redrawing under a drag would drop the card.
    if (this.dragged) {
      this.stale = true;
      return;
    }
    this.drawBar();
    this.drawBody();
  }

  private drawBar(): void {
    const project = this.store.selected;
    // Typing in the search field must survive a redraw caused by an agent.
    const active = this.contentEl.ownerDocument.activeElement;
    const field =
      this.bar.querySelector<HTMLInputElement>("input[type=search]");
    const caret = field && active === field ? field.selectionStart : null;

    this.bar.empty();
    if (!project) return;

    if (this.store.projects.length > 1) {
      const select = this.bar.createEl("select", {
        cls: "dropdown",
        attr: { "aria-label": "Project" },
      });
      for (const p of this.store.projects) {
        select.createEl("option", { text: p.name, value: p.location.root });
      }
      select.value = project.location.root;
      select.addEventListener("change", () => {
        this.filter.milestone = "";
        this.expanded.clear();
        this.store.select(select.value);
      });
    } else {
      this.bar.createSpan({ cls: "muster-project", text: project.name });
    }

    const search = this.bar.createEl("input", {
      type: "search",
      placeholder: "Filter by text, id, label or person",
      value: this.filter.text,
      attr: { "aria-label": "Filter tasks" },
    });
    search.addEventListener("input", () => {
      this.filter.text = search.value;
      this.drawBody();
    });
    if (caret !== null) {
      search.focus();
      search.setSelectionRange(caret, caret);
    }

    const used = [...new Set(project.tasks.map((t) => t.milestone))].filter(
      Boolean,
    );
    if (used.length > 0) {
      const select = this.bar.createEl("select", {
        cls: "dropdown",
        attr: { "aria-label": "Milestone" },
      });
      select.createEl("option", { text: "All milestones", value: "" });
      const named = used.map((id) => ({
        id,
        title: milestoneTitle(project, id),
      }));
      named.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { numeric: true }),
      );
      for (const { id, title } of named) {
        select.createEl("option", { text: title, value: id });
      }
      select.value = this.filter.milestone;
      select.addEventListener("change", () => {
        this.filter.milestone = select.value;
        this.drawBody();
      });
    }

    const add = this.bar.createEl("button", {
      cls: "mod-cta",
      text: "New task",
    });
    add.addEventListener("click", () =>
      new NewTaskModal(this.app, this.store, project).open(),
    );
  }

  private drawBody(): void {
    const scrolls = new Map<string, number>();
    for (const list of this.body.findAll(".muster-cards")) {
      scrolls.set(list.dataset.status ?? "", list.scrollTop);
    }
    const board = this.body.querySelector(".muster-columns");
    const left = board?.scrollLeft ?? 0;
    const active = this.contentEl.ownerDocument.activeElement;
    const focused = this.body.contains(active)
      ? (active as HTMLElement).dataset.id
      : undefined;

    this.body.empty();
    this.drawNotes();
    const project = this.store.selected;
    if (!project) return;

    const tasks = project.tasks.filter((task) => matches(task, this.filter));
    const columns = columnsOf(project.config, tasks);
    const grid = this.body.createDiv({ cls: "muster-columns" });
    for (const column of columns)
      this.drawColumn(grid, project, column, columns);

    grid.scrollLeft = left;
    for (const list of grid.findAll(".muster-cards")) {
      list.scrollTop = scrolls.get(list.dataset.status ?? "") ?? 0;
    }
    if (focused) this.focusCard(focused);
  }

  private drawNotes(): void {
    const { store } = this;
    if (!store.loaded) {
      this.body.createDiv({ cls: "muster-note", text: "Reading…" });
      return;
    }
    for (const { folder, reason } of store.problems) {
      this.body.createDiv({ cls: "muster-note", text: `${folder}: ${reason}` });
    }
    const unreadable = store.selected?.unreadable ?? [];
    if (unreadable.length > 0) {
      const box = this.body.createEl("details", { cls: "muster-note" });
      box.createEl("summary", {
        text: `${unreadable.length} files in tasks/ could not be read`,
      });
      for (const { path, reason } of unreadable) {
        box.createDiv({ text: `${path}: ${reason}` });
      }
    }
    if (!store.selected) {
      this.body.createDiv({
        cls: "muster-note",
        text: "This vault has no Backlog.md project. Run backlog init in it, or name a project folder in the plugin's settings.",
      });
    }
    // Only worth saying while what is shown is empty.
    if (store.suggestion && !store.projects.some((p) => p.tasks.length > 0)) {
      const { root } = store.suggestion;
      const note = this.body.createDiv({ cls: "muster-note" });
      note.createSpan({ text: `There is a project above this vault: ${root}` });
      const add = note.createEl("button", { text: "Show it" });
      add.addEventListener("click", () => void store.addFolder(root));
    }
  }

  private drawColumn(
    grid: HTMLElement,
    project: Project,
    column: Column,
    columns: Column[],
  ): void {
    const { status, tasks } = column;
    const el = grid.createEl("section", {
      cls: "muster-column",
      attr: { "aria-label": `${status || "No status"}, ${tasks.length}` },
    });
    const head = el.createDiv({ cls: "muster-column-head" });
    head.createSpan({ text: status || "No status" });
    head.createSpan({ cls: "muster-count", text: String(tasks.length) });

    const cards = el.createDiv({ cls: "muster-cards" });
    cards.dataset.status = status;
    const all = this.expanded.has(status);
    for (const task of all ? tasks : tasks.slice(0, COLUMN_LIMIT)) {
      this.drawCard(cards, project, task, columns);
    }
    if (!all && tasks.length > COLUMN_LIMIT) {
      const more = cards.createEl("button", {
        text: `Show ${tasks.length - COLUMN_LIMIT} more`,
      });
      more.addEventListener("click", () => {
        this.expanded.add(status);
        this.drawBody();
      });
    }

    if (!column.configured) return;
    el.addEventListener("dragover", (event) => {
      if (!this.dragged) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      el.addClass("is-target");
    });
    el.addEventListener("dragleave", (event) => {
      if (!el.contains(event.relatedTarget as Node | null))
        el.removeClass("is-target");
    });
    el.addEventListener("drop", (event) => {
      if (!this.dragged) return;
      event.preventDefault();
      el.removeClass("is-target");
      const task = project.tasks.find((t) => t.id === this.dragged);
      if (task) void this.move(project, task, status);
    });
  }

  private drawCard(
    list: HTMLElement,
    project: Project,
    task: Task,
    columns: Column[],
  ): void {
    const card = list.createDiv({
      cls: "muster-card",
      attr: { tabindex: "0", role: "button", draggable: "true" },
    });
    card.dataset.id = task.id;

    const top = card.createDiv({ cls: "muster-card-top" });
    top.createSpan({ text: task.id });
    if (task.priority) {
      top.createSpan({
        cls: "muster-priority",
        text: task.priority,
        attr: { "data-priority": task.priority.toLowerCase() },
      });
    }
    card.createDiv({ cls: "muster-title", text: task.title });

    const meta = card.createDiv({ cls: "muster-meta" });
    if (task.criteria.length > 0) {
      const met = task.criteria.filter((c) => c.checked).length;
      const progress = meta.createSpan({ cls: "muster-progress" });
      setIcon(progress.createSpan(), "list-checks");
      progress.createSpan({ text: `${met}/${task.criteria.length}` });
      progress.ariaLabel = `${met} of ${task.criteria.length} criteria met`;
    }
    if (task.milestone) {
      meta.createSpan({ text: milestoneTitle(project, task.milestone) });
    }
    for (const label of task.labels)
      meta.createSpan({ cls: "muster-label", text: label });
    for (const name of task.assignee) meta.createSpan({ text: name });
    if (!meta.hasChildNodes()) meta.remove();

    card.addEventListener("click", () => this.openTask(project, task));
    card.addEventListener("keydown", (event) =>
      this.onCardKey(event, project, task, columns),
    );
    card.addEventListener("dragstart", (event) => {
      this.dragged = task.id;
      card.addClass("is-dragged");
      event.dataTransfer?.setData("text/plain", `${task.id} ${task.title}`);
    });
    card.addEventListener("dragend", () => {
      this.dragged = null;
      card.removeClass("is-dragged");
      if (this.stale) {
        this.stale = false;
        this.refresh();
      }
    });
  }

  private openTask(project: Project, task: Task): void {
    new TaskModal(this.app, this.store, project.location.root, task.id).open();
  }

  private focusCard(id: string): void {
    this.body
      .findAll(".muster-card")
      .find((card) => card.dataset.id === id)
      ?.focus();
  }

  /** Arrows walk the board; with Shift, left and right carry the card along. */
  private onCardKey(
    event: KeyboardEvent,
    project: Project,
    task: Task,
    columns: Column[],
  ): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.openTask(project, task);
      return;
    }
    const at = columns.findIndex((c) => c.tasks.includes(task));
    const row = columns[at]?.tasks.indexOf(task) ?? 0;
    const step =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;

    if (step !== 0 && event.shiftKey) {
      event.preventDefault();
      const target = columns[at + step];
      if (target?.configured) void this.move(project, task, target.status);
      return;
    }
    let next: Task | undefined;
    if (event.key === "ArrowDown") next = columns[at]?.tasks[row + 1];
    else if (event.key === "ArrowUp") next = columns[at]?.tasks[row - 1];
    else if (step !== 0) {
      // Past empty columns to the next one that has a card.
      for (
        let i = at + step;
        i >= 0 && i < columns.length && !next;
        i += step
      ) {
        const { tasks = [] } = columns[i] ?? {};
        next = tasks[Math.min(row, tasks.length - 1, COLUMN_LIMIT - 1)];
      }
    } else return;
    event.preventDefault();
    if (next) this.focusCard(next.id);
  }

  private async move(
    project: Project,
    task: Task,
    status: string,
  ): Promise<void> {
    if (task.status.toLowerCase() === status.toLowerCase()) return;
    const card = this.body
      .findAll(".muster-card")
      .find((el) => el.dataset.id === task.id);
    card?.addClass("is-busy");
    try {
      await this.store.edit(project, task.id, {
        field: "status",
        value: status,
      });
    } catch (error) {
      report(error);
      card?.removeClass("is-busy");
    }
  }
}
