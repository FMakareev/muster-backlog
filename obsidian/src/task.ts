import {
  Component,
  MarkdownRenderer,
  Modal,
  Notice,
  Setting,
  type App,
  type DropdownComponent,
} from "obsidian";
import { relative, isAbsolute, sep } from "node:path";
import { report } from "./board";
import type { Edit } from "./cli";
import type { Criterion, Task } from "./parse";
import { assigneeField } from "./people";
import { milestoneTitle, type Project } from "./project";
import type { Store } from "./store";

/** The vault path of a file, or null when it is outside or not indexed. */
function vaultPath(app: App, vault: string, path: string): string | null {
  const inside = relative(vault, path);
  if (inside.startsWith("..") || isAbsolute(inside)) return null;
  const normal = inside.split(sep).join("/");
  return app.vault.getFileByPath(normal) ? normal : null;
}

async function openFile(app: App, vault: string, path: string): Promise<void> {
  const inside = vaultPath(app, vault, path);
  if (inside) {
    await app.workspace.openLinkText(inside, "", "tab");
    return;
  }
  const { shell } = await import("electron");
  const failed = await shell.openPath(path);
  if (failed) new Notice(failed);
}

/** Stored in UTC, with or without saying so. */
function shownDate(stored: string): string {
  const iso = stored.trim().replace(" ", "T");
  const date = new Date(
    /T.*(Z|[+-]\d\d:?\d\d)$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`,
  );
  return Number.isNaN(date.getTime())
    ? stored
    : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function priorityOptions(
  select: DropdownComponent,
  project: Project,
  now: string,
) {
  if (!now) select.addOption("", "None");
  for (const p of project.config.priorities)
    select.addOption(p.toLowerCase(), p);
  if (now && !project.config.priorities.some((p) => p.toLowerCase() === now)) {
    select.addOption(now, now);
  }
}

/** One task: everything it says, and the fields worth changing from here. */
export class TaskModal extends Modal {
  private rendered = new Component();
  private stop: (() => void) | undefined;
  /** Writes under way. They queue: a second edit must not be dropped. */
  private pending = 0;
  private stale = false;
  /** The section or comment being written; a redraw must not take it away. */
  private editing = false;
  private warned = false;

  constructor(
    app: App,
    private readonly store: Store,
    private readonly root: string,
    private readonly id: string,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("muster-task");
    this.stop = this.store.subscribe(() => this.refresh());
    this.draw();
  }

  onClose(): void {
    this.stop?.();
    this.rendered.unload();
    this.contentEl.empty();
  }

  /** Draws unless that would take away something being written. */
  private refresh(): void {
    const active = this.contentEl.ownerDocument.activeElement;
    const typing =
      active !== null &&
      active.instanceOf(HTMLInputElement) &&
      active.type === "text" &&
      this.contentEl.contains(active) &&
      active.value !== active.defaultValue;
    this.stale = this.pending > 0 || this.editing || typing;
    if (!this.stale) this.draw();
  }

  /** fromEditor: the edit is the text being written, which is then done. */
  private async change(edit: Edit, fromEditor = false): Promise<boolean> {
    const found = this.store.find(this.root, this.id);
    if (!found) return false;
    this.pending++;
    this.modalEl.addClass("is-busy");
    let saved = true;
    try {
      await this.store.edit(found.project, this.id, edit);
    } catch (error) {
      saved = false;
      report(error);
    }
    this.pending--;
    this.modalEl.toggleClass("is-busy", this.pending > 0);
    if (saved && fromEditor) this.editing = false;
    // After a refusal too: the control still shows what was not written.
    this.refresh();
    return saved;
  }

  private draw(): void {
    const scroll = this.modalEl.scrollTop;
    this.rendered.unload();
    this.rendered = new Component();
    this.rendered.load();
    this.contentEl.empty();

    const found = this.store.find(this.root, this.id);
    if (!found) {
      this.setTitle(this.id);
      this.contentEl.createEl("p", {
        text: "This task is no longer on the board.",
      });
      return;
    }
    const { project, task } = found;
    this.setTitle(task.title);

    const line = this.contentEl.createDiv({ cls: "muster-task-line" });
    line.createSpan({ text: `${task.id} in ${project.name}` });
    const open = line.createEl("a", { text: "Open the file", href: "#" });
    open.addEventListener("click", (event) => {
      event.preventDefault();
      if (vaultPath(this.app, this.store.vault, task.path)) this.close();
      openFile(this.app, this.store.vault, task.path).catch(report);
    });

    this.drawFields(project, task);
    this.drawText(task, "Description", "description", task.description);
    this.drawCriteria("Acceptance criteria", "criterion", task.criteria);
    this.drawCriteria("Definition of done", "done", task.done);
    this.drawText(task, "Plan", "plan", task.plan);
    this.drawText(task, "Notes", "notes", task.notes);
    if (task.finalSummary)
      this.drawText(task, "Final summary", null, task.finalSummary);
    this.drawComments(task);
    this.modalEl.scrollTop = scroll;
  }

  private drawFields(project: Project, task: Task): void {
    const fields = this.contentEl.createDiv({ cls: "muster-fields" });

    new Setting(fields).setName("Status").addDropdown((select) => {
      const { statuses } = project.config;
      const known = statuses.find(
        (s) => s.toLowerCase() === task.status.toLowerCase(),
      );
      if (!known) select.addOption(task.status, task.status || "None");
      for (const status of statuses) select.addOption(status, status);
      select.setValue(known ?? task.status);
      select.onChange((value) => void this.change({ field: "status", value }));
    });

    new Setting(fields).setName("Priority").addDropdown((select) => {
      const now = task.priority.toLowerCase();
      priorityOptions(select, project, now);
      select.setValue(now);
      select.onChange(
        (value) => void this.change({ field: "priority", value }),
      );
    });

    new Setting(fields).setName("Milestone").addDropdown((select) => {
      select.addOption("", "None");
      for (const m of project.milestones) select.addOption(m.id, m.title);
      const known = project.milestones.find(
        (m) => m.id.toLowerCase() === task.milestone.toLowerCase(),
      );
      if (task.milestone && !known)
        select.addOption(task.milestone, task.milestone);
      select.setValue(known?.id ?? task.milestone);
      select.onChange(
        (value) => void this.change({ field: "milestone", value }),
      );
    });

    new Setting(fields).setName("Assignee").addText((input) => {
      input.inputEl.addEventListener("blur", () => {
        if (this.stale) window.setTimeout(() => this.refresh());
      });
      assigneeField(
        this.app,
        input,
        task.assignee.join(", "),
        () => this.store.people(this.root),
        (value) => void this.change({ field: "assignee", value }),
      );
    });

    const facts = [
      task.labels.length > 0 && `Labels: ${task.labels.join(", ")}`,
      task.type && `Type: ${task.type}`,
      task.parent && `Part of ${task.parent}`,
      task.dependencies.length > 0 &&
        `Depends on ${task.dependencies.join(", ")}`,
    ].filter(Boolean);
    if (facts.length > 0) {
      this.contentEl.createDiv({
        cls: "muster-task-line",
        text: facts.join(" · "),
      });
    }
  }

  private drawText(
    task: Task,
    heading: string,
    field: "description" | "plan" | "notes" | null,
    value: string,
  ): void {
    const box = this.contentEl.createDiv({ cls: "muster-section" });
    const head = box.createDiv({ cls: "muster-section-head" });
    head.createEl("h3", { text: heading });
    const body = box.createDiv();
    if (value) {
      // Links resolve as they would in the note itself.
      const source = vaultPath(this.app, this.store.vault, task.path) ?? "";
      void MarkdownRenderer.render(
        this.app,
        value,
        body,
        source,
        this.rendered,
      );
    }
    if (!field) return;
    const edit = head.createEl("button", {
      text: value ? "Edit" : "Add",
      attr: {
        "aria-label": `${value ? "Edit" : "Add"} ${heading.toLowerCase()}`,
      },
    });
    edit.addEventListener("click", () => {
      if (this.editing) {
        new Notice("Save or cancel the other text first.");
        return;
      }
      edit.remove();
      body.empty();
      this.drawEditor(body, value, "Save", (text) =>
        this.change({ field, value: text }, true),
      );
    });
  }

  private drawEditor(
    into: HTMLElement,
    value: string,
    action: string,
    save: (text: string) => Promise<boolean>,
  ): void {
    this.editing = true;
    const area = into.createEl("textarea", { cls: "muster-editor" });
    area.defaultValue = value;
    area.rows = Math.min(20, Math.max(5, value.split("\n").length + 1));
    const buttons = into.createDiv({ cls: "muster-buttons" });
    const cancel = buttons.createEl("button", { text: "Cancel" });
    const store = buttons.createEl("button", { cls: "mod-cta", text: action });
    const submit = () => {
      const text = area.value.trim();
      if (text === "") new Notice("There is nothing to save.");
      else void save(text);
    };
    const leave = () => {
      this.editing = false;
      this.refresh();
    };
    cancel.addEventListener("click", leave);
    store.addEventListener("click", submit);
    area.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit();
    });
    area.addEventListener("input", () => (this.warned = false));
    area.focus();
  }

  /** Escape and a click outside must not drop unsaved text silently. */
  close(): void {
    const area =
      this.contentEl.querySelector<HTMLTextAreaElement>(".muster-editor");
    if (
      this.editing &&
      area &&
      area.value !== area.defaultValue &&
      !this.warned
    ) {
      new Notice("The text is not saved. Close once more to drop it.");
      this.warned = true;
      return;
    }
    super.close();
  }
  private drawCriteria(
    heading: string,
    field: "criterion" | "done",
    items: Criterion[],
  ): void {
    if (items.length === 0) return;
    const box = this.contentEl.createDiv({ cls: "muster-section" });
    box
      .createDiv({ cls: "muster-section-head" })
      .createEl("h3", { text: heading });
    for (const item of items) {
      const row = box.createEl("label", { cls: "muster-criterion" });
      const tick = row.createEl("input", { type: "checkbox" });
      tick.checked = item.checked;
      row.createSpan({ text: item.text });
      tick.addEventListener("change", () => {
        const edit = { field, index: item.index, checked: tick.checked };
        void this.change(edit).then((saved) => {
          if (!saved) tick.checked = item.checked;
        });
      });
    }
  }

  private drawComments(task: Task): void {
    const box = this.contentEl.createDiv({ cls: "muster-section" });
    const head = box.createDiv({ cls: "muster-section-head" });
    head.createEl("h3", { text: "Comments" });
    for (const comment of task.comments) {
      const item = box.createDiv({ cls: "muster-comment" });
      item.createDiv({
        cls: "muster-task-line",
        text: [comment.author, shownDate(comment.created)]
          .filter(Boolean)
          .join(" · "),
      });
      void MarkdownRenderer.render(
        this.app,
        comment.body,
        item,
        "",
        this.rendered,
      );
    }
    const add = head.createEl("button", {
      text: "Add",
      attr: { "aria-label": "Add comment" },
    });
    add.addEventListener("click", () => {
      if (this.editing) {
        new Notice("Save or cancel the other text first.");
        return;
      }
      add.remove();
      this.drawEditor(box.createDiv(), "", "Comment", (value) =>
        this.change({ field: "comment", value }, true),
      );
    });
  }
}

export class NewTaskModal extends Modal {
  private title = "";
  private description = "";
  private status: string;
  private priority = "";
  private milestone = "";
  private assignee = "";
  private criteria = "";
  private busy = false;

  constructor(
    app: App,
    private readonly store: Store,
    private readonly project: Project,
  ) {
    super(app);
    this.status = project.config.defaultStatus;
  }

  onOpen(): void {
    const { contentEl, project } = this;
    this.modalEl.addClass("muster-task");
    this.setTitle(`New task in ${project.name}`);

    new Setting(contentEl).setName("Title").addText((input) => {
      input.onChange((value) => (this.title = value));
      input.inputEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) void this.submit();
      });
      window.setTimeout(() => input.inputEl.focus());
    });
    new Setting(contentEl)
      .setName("Description")
      .addTextArea((area) =>
        area.onChange((value) => (this.description = value)),
      );
    new Setting(contentEl)
      .setName("Acceptance criteria")
      .setDesc("One on each line")
      .addTextArea((area) => area.onChange((value) => (this.criteria = value)));
    new Setting(contentEl).setName("Status").addDropdown((select) => {
      for (const status of project.config.statuses)
        select.addOption(status, status);
      select.setValue(this.status).onChange((value) => (this.status = value));
    });
    new Setting(contentEl).setName("Priority").addDropdown((select) => {
      priorityOptions(select, project, "");
      select.setValue("").onChange((value) => (this.priority = value));
    });
    if (project.milestones.length > 0) {
      new Setting(contentEl).setName("Milestone").addDropdown((select) => {
        select.addOption("", "None");
        for (const m of project.milestones) {
          select.addOption(m.id, milestoneTitle(project, m.id));
        }
        select.onChange((value) => (this.milestone = value));
      });
    }
    new Setting(contentEl).setName("Assignee").addText((input) =>
      assigneeField(
        this.app,
        input,
        "",
        () => this.store.people(project.location.root),
        (value) => (this.assignee = value),
      ),
    );
    new Setting(contentEl).addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(() => void this.submit()),
    );
  }

  private async submit(): Promise<void> {
    if (this.busy) return;
    if (this.title.trim() === "") {
      new Notice("A task needs a title.");
      return;
    }
    this.busy = true;
    this.modalEl.addClass("is-busy");
    try {
      const id = await this.store.create(this.project, {
        title: this.title.trim(),
        description: this.description.trim(),
        status: this.status,
        priority: this.priority,
        milestone: this.milestone,
        assignee: this.assignee,
        criteria: this.criteria
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      });
      new Notice(id ? `Created ${id}` : "Created the task");
      this.close();
    } catch (error) {
      report(error);
    } finally {
      this.busy = false;
      this.modalEl.removeClass("is-busy");
    }
  }
}

/** Asked once for each project, before Backlog.md 2 first runs in it. */
export class UpgradeModal extends Modal {
  private agreed = false;

  constructor(
    app: App,
    private readonly project: Project,
    private readonly version: string,
    private readonly answer: (agreed: boolean) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("Let Backlog.md upgrade this project?");
    this.contentEl.createEl("p", {
      text: `Backlog.md ${this.version} rewrites a project's files the first time it runs there, if an older version made them. Commit ${this.project.name} first, so that the change can be reviewed.`,
    });
    new Setting(this.contentEl)
      .addButton((button) =>
        button.setButtonText("Cancel").onClick(() => this.close()),
      )
      .addButton((button) =>
        button
          .setButtonText("Continue")
          .setCta()
          .onClick(() => {
            this.agreed = true;
            this.close();
          }),
      );
  }

  onClose(): void {
    this.answer(this.agreed);
  }
}
