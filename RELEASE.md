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
   git tag 1.0.1 && git push origin 1.0.1
   ```

5. The *Release* workflow builds and creates a **draft** with `main.js`,
   `manifest.json` and `styles.css`. Read it over, then publish it.

## Community plugin list (once)

Sign in at [community.obsidian.md](https://community.obsidian.md) with the
GitHub account that owns the repository and submit the plugin. The identifier is
`iiif-plus-plus` and the name `IIIF++`. The identifier can never change
afterwards. Before submitting, check the code with
[`eslint-plugin-obsidianmd`](https://github.com/obsidianmd/eslint-plugin).
