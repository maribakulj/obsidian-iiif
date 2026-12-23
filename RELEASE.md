# Releasing

1. Set the same version in `manifest.json` and `package.json`, and map it to
   `minAppVersion` in `versions.json`. Update `CHANGELOG.md`.
2. Run `npm run build`, `npm test` and `npm run test:ui`.
3. Try the built files in a real vault, on a computer and on a phone: import a
   manifest, insert a region, refresh. The automatic tests use a stand-in for
   Obsidian, so they cannot replace this.
4. Tag the commit with the bare version number, without a `v`, because
   Obsidian looks for a release named exactly like the version:

   ```bash
   git tag 2.3.0 && git push origin 2.3.0
   ```

5. The *Release* workflow builds and creates a **draft** with `main.js`,
   `manifest.json` and `styles.css`. Read it over, then publish it.

## Community directory

IIIF++ is listed in the
[Obsidian Community directory](https://community.obsidian.md/plugins/iiif-plus)
under the identifier `iiif-plus`, which can never change. A published release
reaches users without resubmitting. The directory scans each release and
rebuilds `main.js` from the tagged commit: its findings appear on the entry's
page at [community.obsidian.md](https://community.obsidian.md), under
*Plugins*. The name, descriptions and categories shown there are edited on the
same page; keep the short description in step with `manifest.json`. To check
the code before a release, use
[`eslint-plugin-obsidianmd`](https://github.com/obsidianmd/eslint-plugin).
