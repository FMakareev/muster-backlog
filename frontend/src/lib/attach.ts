/**
 * Attaching a file to text being written.
 *
 * A screenshot is pasted, a recording is dropped or picked; either way the
 * file is copied under the project's assets folder by the backend, and what
 * comes back is a reference. The text gets a Markdown line for it at the
 * caret — an image for a picture, a link for anything else — and the
 * reference goes out with the note as one of its references, so the file is
 * findable even when the line is later edited away.
 */

/** A file the backend has stored, as the form keeps it until capture. */
export interface Attachment {
  /** The reference to write: `assets/images/2026-09-26-shot-1a2b.png`. */
  ref: string;
  /** The file's original name, for the link text. */
  name: string;
  /** image, video or file. */
  kind: string;
}

/** The Markdown line that puts an attachment into a body. */
export function snippet(attachment: Attachment): string {
  const text = attachment.name.replace(/[[\]]/g, "");
  const link = `[${text}](${attachment.ref})`;
  return attachment.kind === "image" ? `!${link}` : link;
}

/**
 * Put a snippet into text at a selection, on a line of its own.
 *
 * Pasting an image into the middle of a sentence should not weld the image
 * to the words, so the snippet gets a line break before it when the caret
 * is not at a line start, and always one after, so typing goes on below.
 */
export function insertSnippet(
  value: string,
  start: number,
  end: number,
  text: string,
): { value: string; caret: number } {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before === "" || before.endsWith("\n") ? "" : "\n";
  const inserted = lead + text + "\n";
  return {
    value: before + inserted + after,
    caret: before.length + inserted.length,
  };
}

/** The files a paste carries, if it carries any. */
export function pastedFiles(event: ClipboardEvent): File[] {
  const files = event.clipboardData?.files;
  return files ? Array.from(files) : [];
}

/**
 * A file's content as base64, which is how bytes cross the bridge.
 *
 * Read as a data URL and cut at the comma rather than hand-encoded: the
 * browser does the encoding natively and a screenshot is a few megabytes.
 */
export function encode(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const url = String(reader.result ?? "");
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * A name for a pasted file.
 *
 * A screenshot from the clipboard arrives as `image.png` on every platform,
 * which is a name only in the sense that it is not empty. The stored file is
 * dated and suffixed by the backend, so a bare name is fine; a file without
 * one is named after its type, so a paste of unknown origin is still a file
 * with an extension.
 */
export function pastedName(file: File): string {
  if (file.name && file.name !== "") return file.name;
  const ext = file.type.split("/")[1];
  return ext ? `pasted.${ext}` : "pasted";
}
