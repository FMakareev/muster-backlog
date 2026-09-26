/**
 * Files a task points at.
 *
 * Backlog.md keeps them under `backlog/assets` and writes the reference as
 * `assets/<relative path>` — the form its own guidelines document and its
 * browser serves. A document in `docs/` writes `../assets/...`, relative to
 * itself, which is the form Backlog.md's own repository uses; both mean the
 * same file. This module is the frontend half of the rule the Go side
 * enforces: a body may name a file inside that folder and nothing else.
 */

/** Where the window fetches a project's files from. Mirrors app.AssetRoute. */
export const ASSET_ROUTE = "/project-assets";

/**
 * The canonical `assets/...` form of a reference, or null when the reference
 * is something else: a URL, a path elsewhere in the repository, or an
 * attempt to climb out of the folder.
 */
export function assetRef(ref: string): string | null {
  let clean = ref.trim();
  if (clean.startsWith("./")) clean = clean.slice(2);
  if (clean.startsWith("../")) clean = clean.slice(3);
  if (clean === "" || clean.startsWith("/") || /[\\:]/.test(clean)) return null;
  if (!clean.startsWith("assets/")) return null;
  const segments = clean.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  return clean;
}

/** The URL the window loads a project's file from. */
export function assetURL(project: string, ref: string): string {
  const query = new URLSearchParams({ project, file: ref });
  return `${ASSET_ROUTE}?${query.toString()}`;
}

/** The file's own name, for link text. */
export function assetName(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

/** Whether a reference is a picture, which is shown rather than linked. */
export function isImageRef(ref: string): boolean {
  return /\.(png|jpe?g|gif|svg|webp|avif)$/i.test(ref);
}

/** The references of a task that point at files in its assets folder. */
export function assetRefs(references: string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const ref of references ?? []) {
    const clean = assetRef(ref);
    if (clean) out.push(clean);
  }
  return out;
}
