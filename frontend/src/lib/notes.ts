/**
 * Splitting a quick note into what Backlog.md can hold.
 *
 * A note is captured by its title and the CLI refuses one without, but a
 * thought does not arrive as a title and a body. So the first line is the
 * title and the rest is the description — the convention every notes
 * application settled on, and the one that costs the person nothing to learn.
 */

/** The longest title a quick note is given. Past this the title is a summary
 *  of the first line and the whole text moves into the description. */
export const TITLE_LIMIT = 80;

export interface SplitNote {
  title: string;
  description: string;
  /** Whether the title is a cut of the first line rather than the line itself. */
  cut: boolean;
}

/**
 * Cut a line to the limit at a word boundary, marked with an ellipsis.
 *
 * Cut at the last space before the limit so a word is not split mid-way; a
 * line with no space in reach is cut hard, since a title that is one unbroken
 * token has no better place to break.
 */
export function cutTitle(line: string, limit = TITLE_LIMIT): string {
  if (line.length <= limit) return line;
  const room = limit - 1;
  const at = line.lastIndexOf(" ", room);
  const head = at > 0 ? line.slice(0, at) : line.slice(0, room);
  return head.trimEnd() + "…";
}

/**
 * The first non-empty line becomes the title; what follows is the description.
 *
 * When the first line is longer than the limit the title is a cut of it and
 * the description holds the whole text, so nothing typed is lost to the cut.
 * Empty text gives an empty title, which is how the caller knows there is
 * nothing to capture.
 */
export function splitNote(text: string, limit = TITLE_LIMIT): SplitNote {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first < 0) return { title: "", description: "", cut: false };

  const line = lines[first].trim();
  const rest = lines
    .slice(first + 1)
    .join("\n")
    .replace(/^\n+/, "")
    .trimEnd();

  if (line.length <= limit) {
    return { title: line, description: rest, cut: false };
  }
  const whole = lines.slice(first).join("\n").trimEnd();
  return { title: cutTitle(line, limit), description: whole, cut: true };
}
