import esbuild from "esbuild";
import { readFileSync } from "fs";
import process from "process";
import builtins from "builtin-modules";

const parserLicense = readFileSync("node_modules/@iiif/parser/LICENSE", "utf8").trim();

const banner = `/*
IIIF++ for Obsidian. Generated file: the source is at
https://github.com/maribakulj/obsidian-iiif (Apache License 2.0).

Includes @iiif/parser:
${parserLicense}
*/`;

const prod = process.argv[2] === "production";

const context = await esbuild.context({
  banner: { js: banner },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtins,
  ],
  format: "cjs",
  target: "es2022",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
  minify: prod,
});

if (prod) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
