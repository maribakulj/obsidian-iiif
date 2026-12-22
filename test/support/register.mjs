import { registerHooks } from "node:module";

const shim = new URL("./obsidian.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "obsidian" ? { url: shim, shortCircuit: true } : next(specifier, context),
});
