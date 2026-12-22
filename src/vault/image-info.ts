import type { PluginContext } from "../context.ts";
import type { RequestOptions } from "../core/http/client.ts";
import { type ImageInfo, parseImageInfo } from "../core/iiif/image-info.ts";

export async function loadImageInfo(
  ctx: PluginContext,
  service: string,
  opts: RequestOptions = {},
): Promise<ImageInfo> {
  const { data } = await ctx.http.json(`${service}/info.json`, opts);
  return parseImageInfo(data);
}
