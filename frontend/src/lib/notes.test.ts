import { describe, expect, it } from "vitest";
import { cutTitle, splitNote, TITLE_LIMIT } from "./notes";

/**
 * The title rule of the quick capture form.
 *
 * Backlog.md captures a note by its title and refuses one without, so the
 * form has to make one out of free text. The rule is the first line, and
 * these are the edges of it.
 */
describe("splitNote", () => {
  it("makes the first line the title and the rest the description", () => {
    expect(splitNote("Fix the inbox\nIt does not capture.\nAt all.")).toEqual({
      title: "Fix the inbox",
      description: "It does not capture.\nAt all.",
      cut: false,
    });
  });

  it("gives a single line a title and no description", () => {
    expect(splitNote("Just a thought")).toEqual({
      title: "Just a thought",
      description: "",
      cut: false,
    });
  });

  it("ignores blank lines before the title and between it and the body", () => {
    expect(splitNote("\n\n  Title  \n\n\nBody line\n\n")).toEqual({
      title: "Title",
      description: "Body line",
      cut: false,
    });
  });

  it("keeps blank lines inside the body", () => {
    expect(splitNote("Title\nOne\n\nTwo").description).toBe("One\n\nTwo");
  });

  it("returns an empty title for text with nothing in it", () => {
    const empty = { title: "", description: "", cut: false };
    expect(splitNote("")).toEqual(empty);
    expect(splitNote(" \n\t\n")).toEqual(empty);
  });

  it("normalises Windows line endings", () => {
    expect(splitNote("Title\r\nBody\r\nMore")).toEqual({
      title: "Title",
      description: "Body\nMore",
      cut: false,
    });
  });

  it("cuts a long first line at a word and keeps the whole text as the body", () => {
    const long =
      "A first line that runs on well past the limit the form gives a title, " +
      "because a thought does not know it is a title";
    const body = "And then some detail.";
    const note = splitNote(`${long}\n${body}`);

    expect(long.length).toBeGreaterThan(TITLE_LIMIT);
    expect(note.title.length).toBeLessThanOrEqual(TITLE_LIMIT);
    expect(note.title.endsWith("…")).toBe(true);
    // Cut at a word: the character before the ellipsis is not mid-word.
    expect(long.startsWith(note.title.slice(0, -1) + " ")).toBe(true);
    expect(note.description).toBe(`${long}\n${body}`);
    expect(note.cut).toBe(true);
  });

  it("keeps a first line exactly at the limit whole", () => {
    const exact = "x".repeat(TITLE_LIMIT);
    expect(splitNote(exact)).toEqual({
      title: exact,
      description: "",
      cut: false,
    });
  });
});

describe("cutTitle", () => {
  it("leaves a short line alone", () => {
    expect(cutTitle("short", 10)).toBe("short");
  });

  it("cuts at the last space that fits, with the ellipsis inside the limit", () => {
    expect(cutTitle("one two three four", 12)).toBe("one two…");
    expect(cutTitle("one two three four", 12).length).toBeLessThanOrEqual(12);
  });

  it("cuts hard when there is no space to cut at", () => {
    expect(cutTitle("abcdefghijklmnop", 8)).toBe("abcdefg…");
  });

  it("drops trailing spaces before the ellipsis", () => {
    expect(cutTitle("one  two three", 6)).toBe("one…");
  });
});
