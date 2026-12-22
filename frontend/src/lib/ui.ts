import { atom, computed } from "nanostores";
import { BoardService } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app";
import { TaskView as TaskViewMode } from "../../bindings/github.com/FMakareev/muster-backlog/internal/settings/models";
import {
  drafts,
  milestoneKey,
  milestones,
  projects,
  settings as settingsStore,
  tasks,
} from "./board";
import type { ScreenID } from "./screens";

/** Which screen is showing. */
export const screen = atom<ScreenID>("board");

/**
 * Which project is focused in the roll, by path.
 *
 * Empty means all of them, which is the point of the application and therefore
 * the default. Focusing one is a temporary narrowing, not a mode.
 */
export const focusedProject = atom<string>("");

export function toggleProject(path: string): void {
  focusedProject.set(focusedProject.get() === path ? "" : path);
}

/**
 * Which project a form starts on.
 *
 * The rule, wherever something has to be created somewhere: the project the
 * person is already looking at, and the first registered one when they are
 * looking at all of them. Never nothing - a picker that starts empty makes
 * every creation two decisions instead of one, and the second is a decision
 * the interface already knows the answer to.
 *
 * Broken projects are skipped: they cannot be written to.
 *
 * Anything else that has to choose a project should call this rather than
 * decide again.
 */
export function defaultProject(): string {
  const healthy = projects.get().filter((p) => p.ok);
  const usable = (path: string) =>
    path !== "" && healthy.some((p) => p.path === path);

  const focused = focusedProject.get();
  if (usable(focused)) return focused;

  // Then wherever the last note went. Capture only pays if it costs nothing,
  // and choosing the same project again is part of that - but it sits below
  // the focused one, because someone looking at a project means that one.
  const last = settingsStore.get().lastProject;
  if (usable(last)) return last;

  return healthy[0]?.path ?? "";
}

/**
 * Remember where a note was captured, for the next one.
 *
 * Written to the preferences rather than held in memory: this is a tool that
 * gets restarted, and a habit that resets every morning is not a habit.
 */
export async function rememberProject(path: string): Promise<void> {
  const current = settingsStore.get();
  if (!path || current.lastProject === path) return;
  const next = { ...current, lastProject: path };
  settingsStore.set(next);
  await BoardService.SaveSettings(next);
}

/**
 * The task the panel is showing, as a reference rather than a copy.
 *
 * Holding a reference is what keeps the panel live: the content is derived
 * from the same task list the board reads, so when the watcher reloads a
 * project the panel follows without asking for anything.
 */
export interface TaskRef {
  project: string;
  kind: string;
  class: string;
  id: string;
}

/**
 * What cards are grouped by inside each column: nothing, project or milestone.
 *
 * SVAR's open edition has no swimlanes, so grouping is expressed by ordering:
 * a column's cards clump instead of interleaving. On a board over nine
 * projects that is the difference between reading a column and scanning it.
 * Milestones are the other axis this backlog is actually planned on.
 */
export const groupBy = computed(settingsStore, (s) => s.groupBy);

const groupCycle = ["", "project", "milestone"] as const;

/** Cycle through the grouping options and remember the choice. */
export async function cycleGrouping(): Promise<void> {
  const current = settingsStore.get();
  const at = groupCycle.indexOf(current.groupBy as (typeof groupCycle)[number]);
  const next = {
    ...current,
    groupBy: groupCycle[(at + 1) % groupCycle.length],
  };
  settingsStore.set(next);
  await BoardService.SaveSettings(next);
}

/**
 * Whether the project roll is shown as a rail rather than in full.
 *
 * The roll used never to collapse, on the grounds that a registered project
 * should always be on screen. The rail keeps that promise at a twelfth of the
 * width: every project is still there, still focusable, and the focused one is
 * still marked. What goes is the reading of the names and the counts, which is
 * what the width was being spent on.
 */
export const rollCollapsed = computed(settingsStore, (s) => s.rollCollapsed);

/** Collapse the roll to the rail, or open it again, and remember which. */
export async function toggleRoll(): Promise<void> {
  const current = settingsStore.get();
  const next = { ...current, rollCollapsed: !current.rollCollapsed };
  settingsStore.set(next);
  await BoardService.SaveSettings(next);
}

/** Whether the preferences panel is open. */
export const showSettings = atom<boolean>(false);

/** Whether the create-task form is open. */
export const showNewTask = atom<boolean>(false);

/**
 * The status the form should start on, empty for the project's own default.
 *
 * Set when the form is opened from somewhere that already implies one - the
 * plus on a board column means "a task here", and asking for the status again
 * on the next screen would be asking a question that has been answered.
 */
export const newTaskStatus = atom<string>("");

export function openNewTask(status = ""): void {
  newTaskStatus.set(status);
  showNewTask.set(true);
}

export function closeNewTask(): void {
  showNewTask.set(false);
  newTaskStatus.set("");
}

/** Whether the problems panel is open. */
export const showProblems = atom<boolean>(false);

export const selected = atom<TaskRef | null>(null);

export function openTask(ref: TaskRef): void {
  selected.set(ref);
}

/**
 * The document or decision the viewer is showing.
 *
 * Kept here rather than inside the viewer so that a search result can open one
 * from anywhere: a hit is a hit whether it is a task or a document, and having
 * only tasks openable made half the search results dead ends.
 */
export const selectedDoc = atom<TaskRef | null>(null);

/**
 * Open whatever a reference points at, on the screen that shows it.
 *
 * Tasks and drafts belong in the panel; documents, decisions and milestones
 * belong in the viewer. Routing by kind here means every caller - search, a
 * dependency link, a list row - can just say "open this".
 */
export function openEntity(ref: TaskRef): void {
  if (
    ref.kind === "document" ||
    ref.kind === "decision" ||
    ref.kind === "milestone"
  ) {
    selectedDoc.set(ref);
    screen.set("docs");
    return;
  }
  openTask(ref);
}

export function closeTask(): void {
  selected.set(null);
}

/**
 * Switch between the side panel and the centred reading view.
 *
 * On a wide screen a column against the edge puts the text a long way from
 * where the eye rests, so which one is used is a preference rather than a mode
 * to rediscover each time.
 */
export async function toggleTaskView(): Promise<void> {
  const current = settingsStore.get();
  const next = {
    ...current,
    taskView:
      current.taskView === TaskViewMode.ViewCentred
        ? TaskViewMode.ViewPanel
        : TaskViewMode.ViewCentred,
  };
  settingsStore.set(next);
  await BoardService.SaveSettings(next);
}

/** The open task, or null. Derived, so it follows a reload. */
export const selectedTask = computed(
  [tasks, drafts, selected],
  (all, waiting, ref) => {
    if (!ref) return null;
    // Drafts are searched too, so a note opens in the panel and can be read
    // whole rather than as the two lines the inbox has room for.
    const found = [...all, ...waiting].find(
      (task) =>
        task.project === ref.project &&
        task.kind === ref.kind &&
        task.class === ref.class &&
        task.id === ref.id,
    );
    return found ?? null;
  },
);

/**
 * Find a task by id inside one project.
 *
 * Ids collide across projects - 200 of 351 in the author's own repositories -
 * so a reference resolves inside its own project and nowhere else.
 */
export function findInProject(project: string, id: string) {
  return (
    tasks
      .get()
      .find(
        (task) =>
          task.project === project &&
          task.id.toLowerCase() === id.toLowerCase(),
      ) ?? null
  );
}

/**
 * Board filters.
 *
 * Without them the board shows every open task at once, which is the dump
 * problem that disqualified the table alternative. Kept in one object so the
 * whole set clears in one action and can be saved as a view.
 */
export interface Filters {
  statuses: string[];
  priorities: string[];
  types: string[];
  labels: string[];
  /**
   * Milestone keys from `milestoneKey`, not the values a task file carries.
   * Ids repeat in every project, so a raw value cannot say which milestone is
   * meant. Anything setting this has to build the key.
   */
  milestones: string[];
  text: string;
}

export const emptyFilters: Filters = {
  statuses: [],
  priorities: [],
  types: [],
  labels: [],
  milestones: [],
  text: "",
};

export const filters = atom<Filters>({ ...emptyFilters });

export const filtersActive = computed(
  filters,
  (f) =>
    f.statuses.length +
      f.priorities.length +
      f.types.length +
      f.labels.length +
      f.milestones.length >
      0 || f.text.trim() !== "",
);

export function clearFilters(): void {
  filters.set({ ...emptyFilters });
}

export function toggleFilter(field: keyof Filters, value: string): void {
  const current = filters.get();
  const list = current[field];
  if (!Array.isArray(list)) return;
  filters.set({
    ...current,
    [field]: list.includes(value)
      ? list.filter((v) => v !== value)
      : [...list, value],
  });
}

/**
 * Bumped whenever a project has been reloaded.
 *
 * Screens that fetch their own data - the documents viewer, the overview -
 * watch this instead of subscribing to every task, so they stay as live as the
 * board without holding a second copy of it.
 */
export const projectChanged = atom<number>(0);

/** Whether search is open. */
export const showSearch = atom<boolean>(false);

/** Whether the filter panel is open. */
export const showFilters = atom<boolean>(false);

/**
 * The tasks currently on screen.
 *
 * Derived in one place so that nothing can disagree about it: the board and the
 * status strip both read this, rather than each filtering for themselves and
 * drifting apart the moment one of them changes.
 */
export const visibleTasks = computed(
  [tasks, focusedProject, filters, milestones],
  (all, focused, f, known) => {
    const matches = (values: string[], value: string) =>
      values.length === 0 ||
      values.some((v) => v.toLowerCase() === (value ?? "").toLowerCase());

    const needle = f.text.trim().toLowerCase();
    // A number typed into the field is an id as often as a word in a title,
    // so both are looked at; a leading # is how people write an id.
    const idNeedle = needle.replace(/^#/, "");

    return all.filter((task) => {
      if (focused && task.project !== focused) return false;
      const e = task.entity;
      if (!matches(f.statuses, e.Status)) return false;
      if (!matches(f.priorities, e.Priority)) return false;
      if (!matches(f.types, e.Type)) return false;
      // Milestones are matched on their identity rather than on the value in
      // the file: the ids repeat in every project, so a raw comparison keeps
      // the m-0 of six projects at once.
      if (
        f.milestones.length > 0 &&
        !f.milestones.includes(milestoneKey(task.project, e.Milestone, known))
      ) {
        return false;
      }
      if (
        f.labels.length > 0 &&
        !(e.Labels ?? []).some((l) =>
          f.labels.some((w) => w.toLowerCase() === l.toLowerCase()),
        )
      ) {
        return false;
      }
      if (
        needle &&
        !e.Title.toLowerCase().includes(needle) &&
        !(idNeedle && task.id.toLowerCase().includes(idNeedle))
      ) {
        return false;
      }
      return true;
    });
  },
);

/**
 * The reference to a task as one string, for use as a key.
 *
 * Ids collide across projects, and archiving is a soft delete that lets one id
 * name two files inside a single project, so the whole ref is the identity.
 */
export const refKey = (r: TaskRef): string =>
  [r.project, r.kind, r.class, r.id].join("\u0000");

/**
 * Which tasks are ticked in the list, by ref.
 *
 * Held as keys rather than as tasks so it survives a reload: the tasks
 * themselves are replaced wholesale when a project is re-read, and a set of
 * stale objects would quietly stop matching anything.
 */
export const chosen = atom<string[]>([]);

export function toggleChosen(ref: TaskRef): void {
  const key = refKey(ref);
  const current = chosen.get();
  chosen.set(
    current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key],
  );
}

export function chooseAll(refs: TaskRef[]): void {
  chosen.set(refs.map(refKey));
}

export function clearChosen(): void {
  chosen.set([]);
}

/**
 * The chosen tasks that are actually on screen.
 *
 * Everything acts on this rather than on the raw set of keys, so narrowing a
 * filter cannot leave tasks in the selection that nobody can see. A bulk
 * change is only trustworthy if what it will touch is what is in front of you.
 */
export const chosenTasks = computed([visibleTasks, chosen], (visible, keys) => {
  const wanted = new Set(keys);
  return visible.filter((task) => wanted.has(refKey(task)));
});
