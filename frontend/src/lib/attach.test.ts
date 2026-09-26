import { describe, expect, it } from "vitest";
import {
  encode,
  insertSnippet,
  pastedFiles,
  pastedName,
  snippet,
} from "./attach";

describe("snippet", () => {
  it("shows a picture and links anything else", () => {
    expect(
      snippet({ ref: "assets/images/a.png", name: "shot.png", kind: "image" }),
    ).toBe("![shot.png](assets/images/a.png)");
    expect(
      snippet({
        ref: "assets/videos/a.webm",
        name: "take.webm",
        kind: "video",
      }),
    ).toBe("[take.webm](assets/videos/a.webm)");
    expect(
      snippet({ ref: "assets/files/a.pdf", name: "spec.pdf", kind: "file" }),
    ).toBe("[spec.pdf](assets/files/a.pdf)");
  });

  it("keeps brackets in a name from breaking the link", () => {
    expect(
      snippet({ ref: "assets/files/a.pdf", name: "a [1].pdf", kind: "file" }),
    ).toBe("[a 1.pdf](assets/files/a.pdf)");
  });
});

describe("insertSnippet", () => {
  it("puts the line on its own line, wherever the caret was", () => {
    // Mid-sentence: broken off with a newline before, and one after.
    expect(insertSnippet("The board after", 9, 9, "![a](b)")).toEqual({
      value: "The board\n![a](b)\n after",
      caret: 18,
    });
    // At the start, or at a line start: no extra break before.
    expect(insertSnippet("", 0, 0, "![a](b)")).toEqual({
      value: "![a](b)\n",
      caret: 8,
    });
    expect(insertSnippet("Title\n", 6, 6, "![a](b)")).toEqual({
      value: "Title\n![a](b)\n",
      caret: 14,
    });
  });

  it("replaces a selection", () => {
    expect(insertSnippet("keep DROP keep", 5, 9, "[x](y)").value).toBe(
      "keep \n[x](y)\n keep",
    );
  });
});

describe("pasted files", () => {
  it("reads the files off a paste and nothing off a text paste", () => {
    const file = new File(["png"], "image.png", { type: "image/png" });
    const withFile = {
      clipboardData: { files: [file] },
    } as unknown as ClipboardEvent;
    expect(pastedFiles(withFile)).toEqual([file]);
    const text = { clipboardData: { files: [] } } as unknown as ClipboardEvent;
    expect(pastedFiles(text)).toEqual([]);
    expect(pastedFiles({} as ClipboardEvent)).toEqual([]);
  });

  it("names a nameless paste after its type", () => {
    expect(pastedName(new File(["x"], "shot.png", { type: "image/png" }))).toBe(
      "shot.png",
    );
    expect(pastedName(new File(["x"], "", { type: "image/png" }))).toBe(
      "pasted.png",
    );
    expect(pastedName(new File(["x"], "", { type: "" }))).toBe("pasted");
  });

  it("encodes content as bare base64", async () => {
    const data = await encode(new Blob(["PNG"], { type: "image/png" }));
    expect(data).toBe(btoa("PNG"));
  });
});
