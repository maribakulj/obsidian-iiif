import type { PluginContext } from "../context.ts";
import { type ImageInfo, parseImageInfo } from "../core/iiif/image-info.ts";

export async function loadImageInfo(
  ctx: PluginContext,
  service: string,
  signal?: AbortSignal,
): Promise<ImageInfo> {
  const { data } = await ctx.http.json(`${service}/info.json`, { signal });
  return parseImageInfo(data);
}
