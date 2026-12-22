import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../fixtures/real/", import.meta.url));

export function real(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(`${dir}${name}.json`, "utf8")) as Record<string, unknown>;
}

export function realText(file: string): string {
  return readFileSync(dir + file, "utf8");
}

export function realManifests(): Array<[string, Record<string, unknown>]> {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f.slice(0, -5), real(f.slice(0, -5))] as [string, Record<string, unknown>])
    .filter(([, j]) => /Manifest$/.test(String(j["type"] ?? j["@type"])));
}
