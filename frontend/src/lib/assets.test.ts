import { describe, expect, it } from "vitest";
import { assetName, assetRef, assetRefs, assetURL, isImageRef } from "./assets";

/**
 * A body may name a file inside the project's assets folder and nothing
 * else. Both written forms mean the same file; everything that would leave
 * the folder is refused before it becomes a URL.
 */
describe("assetRef", () => {
  it("accepts the form tasks write and the form documents write", () => {
    expect(assetRef("assets/images/shot.png")).toBe("assets/images/shot.png");
    expect(assetRef("../assets/images/shot.png")).toBe(
      "assets/images/shot.png",
    );
    expect(assetRef("./assets/uml/d.svg")).toBe("assets/uml/d.svg");
    expect(assetRef(" assets/a.png ")).toBe("assets/a.png");
  });

  it("refuses everything that is not a file in the folder", () => {
    for (const ref of [
      "",
      "assets",
      "assets/",
      "/assets/a.png",
      "../../assets/a.png",
      "assets/../config.yml",
      "assets/images/../../tasks/x.md",
      "https://example.com/assets/a.png",
      "docs/a.png",
      "assets\\a.png",
      "assetsx/a.png",
      "C:assets/a.png",
    ]) {
      expect(assetRef(ref), ref).toBeNull();
    }
  });
});

describe("assetURL", () => {
  it("names the project and the file, both encoded", () => {
    const url = assetURL("/home/me/dev/alpha", "assets/images/a b.png");
    expect(url.startsWith("/project-assets?")).toBe(true);
    const query = new URLSearchParams(url.slice(url.indexOf("?") + 1));
    expect(query.get("project")).toBe("/home/me/dev/alpha");
    expect(query.get("file")).toBe("assets/images/a b.png");
  });
});

describe("the rest", () => {
  it("names a file by its last segment", () => {
    expect(assetName("assets/videos/2026-09-26-take-1a2b.webm")).toBe(
      "2026-09-26-take-1a2b.webm",
    );
  });

  it("tells pictures from the rest by extension", () => {
    expect(isImageRef("assets/images/a.PNG")).toBe(true);
    expect(isImageRef("assets/images/a.webp")).toBe(true);
    expect(isImageRef("assets/videos/a.webm")).toBe(false);
    expect(isImageRef("assets/files/a.pdf")).toBe(false);
  });

  it("picks the file references out of a task's references", () => {
    expect(
      assetRefs([
        "https://example.com",
        "assets/images/a.png",
        "../assets/videos/b.webm",
        "src/main.go",
      ]),
    ).toEqual(["assets/images/a.png", "assets/videos/b.webm"]);
    expect(assetRefs(null)).toEqual([]);
  });
});
