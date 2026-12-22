/** One sentence a user can act on, whatever was thrown. */
export function formatError(e: unknown): string {
  const message = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (!message) return "Unknown error";
  return message.charAt(0).toUpperCase() + message.slice(1).replace(/\.$/, "") + ".";
}
