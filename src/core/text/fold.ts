/** Case, accents and the long s do not matter in a search. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\u017f/g, "s")
    .toLowerCase();
}
