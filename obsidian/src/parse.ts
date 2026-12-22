// The Backlog.md format, read the way Muster's Go parser reads it. Both are
// tested on the samples in testdata/backlog-format.

export type ParseYaml = (text: string) => unknown;

export interface Criterion {
  index: number;
  checked: boolean;
  text: string;
}

export interface TaskComment {
  author: string;
  created: string;
  body: string;
}

export interface Task {
  id: string;
  title: string;
  status: string;
  priority: string;
  type: string;
  assignee: string[];
  labels: string[];
  milestone: string;
  dependencies: string[];
  parent: string;
  ordinal: number | null;
  path: string;
  description: string;
  plan: string;
  notes: string;
  finalSummary: string;
  criteria: Criterion[];
  done: Criterion[];
  comments: TaskComment[];
}

export interface Config {
  name: string;
  statuses: string[];
  priorities: string[];
  defaultStatus: string;
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

function list(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [value];
  return items.map(text).filter((item) => item !== "");
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normaliseNewlines(raw: string): string {
  return raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

/**
 * Takes the first fenced block, anchored at the start of the file: comments
 * inside a task carry bare --- lines of their own.
 */
export function splitFrontmatter(raw: string): { front: string; body: string } {
  const source = normaliseNewlines(raw);
  if (!source.startsWith("---\n")) {
    throw new Error("the file does not begin with frontmatter");
  }
  const end = source.indexOf("\n---", 3);
  if (end < 0) throw new Error("the frontmatter is not closed");
  return {
    front: source.slice(4, end),
    body: source.slice(end + 4).replace(/^\n/, ""),
  };
}

function between(body: string, begin: string, end: string): string {
  const start = body.indexOf(begin);
  if (start < 0) return "";
  const stop = body.indexOf(end, start + begin.length);
  if (stop < 0) return "";
  return body.slice(start + begin.length, stop);
}

function section(body: string, name: string): string {
  return between(
    body,
    `<!-- SECTION:${name}:BEGIN -->`,
    `<!-- SECTION:${name}:END -->`,
  ).trim();
}

function criteria(body: string, name: string): Criterion[] {
  const items: Criterion[] = [];
  const block = between(body, `<!-- ${name}:BEGIN -->`, `<!-- ${name}:END -->`);
  for (const line of block.split("\n")) {
    const found = /^- \[( |x)\] (?:#(\d+) )?(.+)$/.exec(line.trim());
    if (!found) continue;
    items.push({
      // The older form has no number; the CLI counts those by position.
      index: found[2] ? Number(found[2]) : items.length + 1,
      checked: found[1] === "x",
      text: found[3] ?? "",
    });
  }
  return items;
}

function comments(body: string): TaskComment[] {
  const block = between(
    body,
    "<!-- COMMENTS:BEGIN -->",
    "<!-- COMMENTS:END -->",
  ).replace(/<!-- COMMENT:(BEGIN|END) -->/g, "");

  const found: TaskComment[] = [];
  let current: TaskComment | null = null;
  let lines: string[] = [];
  let inBody = false;
  const flush = () => {
    if (current) found.push({ ...current, body: lines.join("\n").trim() });
    current = null;
    lines = [];
    inBody = false;
  };
  for (const line of block.split("\n")) {
    const trimmed = line.trim();
    if (inBody) {
      if (trimmed === "---") flush();
      else lines.push(line);
      continue;
    }
    // An unsigned comment has no author line at all, so either key opens one.
    const key = /^(author|created):(.*)$/.exec(trimmed);
    if (key) {
      const open: TaskComment = current ?? {
        author: "",
        created: "",
        body: "",
      };
      open[key[1] as "author" | "created"] = (key[2] ?? "").trim();
      current = open;
    } else if (trimmed === "---" && current) {
      inBody = true;
    }
  }
  flush();
  return found;
}

export function parseTask(raw: string, path: string, yaml: ParseYaml): Task {
  const { front, body } = splitFrontmatter(raw);
  const fields = record(yaml(front));
  const id = text(fields.id);
  if (id === "") throw new Error("the frontmatter has no id");
  return {
    id,
    title: text(fields.title) || id,
    status: text(fields.status),
    priority: text(fields.priority),
    type: text(fields.type),
    assignee: list(fields.assignee),
    labels: list(fields.labels),
    milestone: text(fields.milestone),
    dependencies: list(fields.dependencies),
    parent: text(fields.parent_task_id),
    ordinal: typeof fields.ordinal === "number" ? fields.ordinal : null,
    path,
    description: section(body, "DESCRIPTION"),
    plan: section(body, "PLAN"),
    notes: section(body, "NOTES"),
    finalSummary: section(body, "FINAL_SUMMARY"),
    criteria: criteria(body, "AC"),
    done: criteria(body, "DOD"),
    comments: comments(body),
  };
}

/** Reads the id and title of a milestone file. */
export function parseMilestone(
  raw: string,
  yaml: ParseYaml,
): { id: string; title: string } {
  const fields = record(yaml(splitFrontmatter(raw).front));
  const id = text(fields.id);
  if (id === "") throw new Error("the frontmatter has no id");
  return { id, title: text(fields.title) || id };
}

export function parseConfig(raw: string, yaml: ParseYaml): Config {
  const source = normaliseNewlines(raw);
  let fields: Record<string, unknown>;
  try {
    fields = record(yaml(source));
  } catch {
    fields = configLines(source);
  }
  const or = (value: string[], fallback: string[]) =>
    value.length > 0 ? value : fallback;
  const statuses = or(list(fields.statuses), ["To Do", "In Progress", "Done"]);
  return {
    name: text(fields.project_name),
    statuses,
    priorities: or(list(fields.priorities), ["High", "Medium", "Low"]),
    defaultStatus: text(fields.default_status) || (statuses[0] ?? ""),
  };
}

/**
 * Backlog.md reads its own config line by line, so it accepts files that are
 * not valid YAML. Refusing a project its own tool opens is not an option.
 */
function configLines(source: string): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const unquote = (value: string) =>
    value.trim().replace(/^(["'])(.*)\1$/, "$2");
  let open: string[] | null = null;
  for (const line of source.split("\n")) {
    const item = /^\s*- (.+)$/.exec(line);
    if (item && open) {
      open.push(unquote(item[1] ?? ""));
      continue;
    }
    open = null;
    const pair = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!pair) continue;
    const key = pair[1] ?? "";
    const value = (pair[2] ?? "").trim();
    if (value === "") {
      open = [];
      fields[key] = open;
    } else if (value.startsWith("[")) {
      fields[key] = value
        .replace(/^\[|\]$/g, "")
        .split(",")
        .map(unquote);
    } else {
      fields[key] = unquote(value);
    }
  }
  return fields;
}

function idParts(id: string): { prefix: string; numbers: number[] } {
  const at = id.lastIndexOf("-");
  return {
    prefix: id.slice(0, Math.max(at, 0)).toLowerCase(),
    numbers: id
      .slice(at + 1)
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0),
  };
}

/** TASK-9 before TASK-10, and TASK-3.2 before TASK-3.10. */
export function compareIds(a: string, b: string): number {
  const left = idParts(a);
  const right = idParts(b);
  if (left.prefix !== right.prefix) return left.prefix < right.prefix ? -1 : 1;
  const length = Math.max(left.numbers.length, right.numbers.length);
  for (let i = 0; i < length; i++) {
    const gap = (left.numbers[i] ?? -1) - (right.numbers[i] ?? -1);
    if (gap !== 0) return gap;
  }
  return 0;
}

/** Backlog.md's own order: ordinals first, then ids. Neither is unique. */
export function compareTasks(a: Task, b: Task): number {
  if (a.ordinal !== null && b.ordinal !== null && a.ordinal !== b.ordinal) {
    return a.ordinal - b.ordinal;
  }
  if ((a.ordinal === null) !== (b.ordinal === null)) {
    return a.ordinal === null ? 1 : -1;
  }
  return compareIds(a.id, b.id);
}
