import { getCurrentUser } from "@/server/auth/current-user";
import { getStorage } from "@/server/container";

/** Serves locally stored uploads to signed-in users. Keys are validated by the provider. */
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...key]">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { key } = await ctx.params;
  const file = await (await getStorage()).read(key.join("/"));
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
