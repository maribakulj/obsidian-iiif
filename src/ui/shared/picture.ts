/** First picture that loads among several addresses, at the top of a tile. */
export function renderPicture(tile: HTMLElement, candidates: string[]): void {
  const missing = (): void =>
    void tile.prepend(tile.createDiv({ cls: "iiif-tile-missing", text: "no preview" }));
  if (candidates.length === 0) return missing();
  const img = tile.createEl("img");
  img.loading = "lazy";
  img.alt = "";
  let i = 0;
  img.addEventListener("error", () => {
    i++;
    if (i < candidates.length) img.src = candidates[i]!;
    else {
      img.remove();
      missing();
    }
  });
  img.src = candidates[0]!;
}
