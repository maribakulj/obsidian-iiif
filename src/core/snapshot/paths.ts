/**
 * Pick a file extension from a URL, mapped to a stable image type.
 * Defaults to `.jpg` when the URL looks like an Image API URL (which
 * ends in `/default.jpg`) or when nothing useful can be inferred.
 */
export function extensionFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
    const dot = last.lastIndexOf(".");
    if (dot > 0) {
      const ext = last.slice(dot).toLowerCase();
      if (/^\.(jpe?g|png|webp|gif|tiff?|jp2)$/.test(ext)) return ext === ".jpeg" ? ".jpg" : ext;
    }
  } catch {
    /* ignore */
  }
  return ".jpg";
}

/**
 * Turn an absolute vault-relative path into a relative reference
 * suitable for a Markdown embed inside a note at `noteFolder`.
 */
export function relativize(fullPath: string, noteFolder: string): string {
  if (noteFolder === "") return fullPath;
  const full = fullPath.split("/");
  const base = noteFolder.split("/");
  let i = 0;
  while (i < full.length && i < base.length && full[i] === base[i]) i++;
  const up = base.length - i;
  const down = full.slice(i);
  return "../".repeat(up) + down.join("/");
}
