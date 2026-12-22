import type { HttpClient } from "../http/client.ts";
import { altoToText } from "./alto.ts";
import { hocrToText } from "./hocr.ts";
import type { TranscriptSource } from "./types.ts";

/** Download a transcript and reduce ALTO or hOCR to readable text. */
export async function fetchTranscriptText(
  http: HttpClient,
  source: TranscriptSource,
  opts: { maxChars?: number } = {},
): Promise<string> {
  if (source.format === "unknown") throw new Error("unknown transcript format");
  const raw = await http.text(source.resource.id);
  const text =
    source.format === "alto" ? altoToText(raw) : source.format === "hocr" ? hocrToText(raw) : raw.trim();
  if (!text) throw new Error("this transcript contains no text");
  return truncate(text, opts.maxChars);
}

function truncate(text: string, maxChars: number | undefined): string {
  if (!maxChars || maxChars <= 0 || text.length <= maxChars) return text;
  return text.slice(0, maxChars).trimEnd() + "\n\n… (truncated)";
}
