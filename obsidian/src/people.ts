// Who a task can be given to, and the field that offers them.

import { AbstractInputSuggest, type App, type TextComponent } from "obsidian";
import type { Task } from "./parse";

const NOBODY = "";

/** The same person, whether or not the name is written with an @. */
function key(name: string): string {
  return name.trim().replace(/^@/, "").toLowerCase();
}

/**
 * Authors from "name<tab>email" lines, the most active first. One email is one
 * person, under the name used most; so is one name with several emails.
 */
export function authors(log: string): string[] {
  const people = new Map<
    string,
    { commits: number; names: Map<string, number> }
  >();
  for (const line of log.split("\n")) {
    const [rawName = "", email = ""] = line.split("\t");
    // A comma would read as two assignees.
    const name = rawName.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (!name || /\[bot\]/i.test(name + email)) continue;
    const id = email.trim().toLowerCase() || key(name);
    const person = people.get(id) ?? { commits: 0, names: new Map() };
    person.commits++;
    person.names.set(name, (person.names.get(name) ?? 0) + 1);
    people.set(id, person);
  }
  const names = [...people.values()]
    .sort((a, b) => b.commits - a.commits)
    .map(({ names }) => [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "");
  return unique(names.map((name) => `@${name.replace(/^@/, "")}`));
}

function unique(names: string[]): string[] {
  const seen = new Set<string>();
  return names.filter((name) => {
    if (seen.has(key(name))) return false;
    seen.add(key(name));
    return true;
  });
}

/** Assignees in use, the most frequent first, then the other authors. */
export function candidates(tasks: Task[], fromGit: string[]): string[] {
  const used = new Map<string, number>();
  for (const name of tasks.flatMap((task) => task.assignee)) {
    used.set(name, (used.get(name) ?? 0) + 1);
  }
  const frequent = [...used].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  // Names in use come first, so their spelling is the one that is kept.
  return unique([...frequent, ...fromGit]);
}

/** The part of a comma-separated list the caret is in. */
function part(value: string, caret: number): { from: number; to: number } {
  const from = value.lastIndexOf(",", caret - 1) + 1;
  const comma = value.indexOf(",", caret);
  return { from, to: comma < 0 ? value.length : comma };
}

/** Puts a name in place of the one the caret is in. */
export function put(value: string, caret: number, name: string): string {
  const { from, to } = part(value, caret);
  return [value.slice(0, from), name, value.slice(to + 1)]
    .flatMap((piece) => piece.split(","))
    .map((piece) => piece.trim())
    .filter(Boolean)
    .join(", ");
}

/**
 * What to offer. A field nobody has typed in offers everyone, with the present
 * assignee first, so that Enter changes nothing. An emptied one offers nobody
 * first, so that Enter does what the person has just asked for.
 */
export function offer(
  people: string[],
  value: string,
  caret: number,
  saved: string,
): string[] {
  const { from, to } = part(value, caret);
  const here = value.slice(from, to);
  const others = new Set(
    [value.slice(0, from), value.slice(to)].join(",").split(",").map(key),
  );
  const free = people.filter((name) => !others.has(key(name)));
  if (value.trim() === "") return saved ? [NOBODY, ...free] : free;
  if (value === saved) {
    const now = key(here);
    return [
      ...free.filter((name) => key(name) === now),
      ...free.filter((name) => key(name) !== now),
    ];
  }
  return free.filter((name) => key(name).includes(key(here)));
}

class PeopleSuggest extends AbstractInputSuggest<string> {
  constructor(
    app: App,
    private readonly input: HTMLInputElement,
    private readonly people: () => Promise<string[]>,
    private readonly saved: () => string,
    private readonly picked: (value: string) => void,
  ) {
    super(app, input);
  }

  private get caret(): number {
    return this.input.selectionStart ?? this.input.value.length;
  }

  protected async getSuggestions(): Promise<string[]> {
    const people = await this.people();
    return offer(people, this.input.value, this.caret, this.saved());
  }

  renderSuggestion(name: string, el: HTMLElement): void {
    el.setText(name === NOBODY ? "Nobody" : name);
  }

  selectSuggestion(name: string): void {
    const value = put(this.input.value, this.caret, name);
    this.setValue(value);
    this.close();
    this.picked(value);
  }
}

/** Makes a text field an assignee field. save gets each new value once. */
export function assigneeField(
  app: App,
  input: TextComponent,
  now: string,
  people: () => Promise<string[]>,
  save: (value: string) => void,
): void {
  let saved = now;
  const keep = (value: string) => {
    if (value === saved) return;
    saved = value;
    save(value);
  };
  input.setPlaceholder("Nobody");
  input.inputEl.defaultValue = now;
  input.inputEl.addEventListener("change", () => keep(input.getValue().trim()));
  new PeopleSuggest(app, input.inputEl, people, () => saved, keep);
  // Obsidian opens the list on focus and on typing. A click in a field that
  // has the focus already, or on another name in it, should offer too.
  input.inputEl.addEventListener("click", () =>
    input.inputEl.dispatchEvent(new Event("input")),
  );
}
