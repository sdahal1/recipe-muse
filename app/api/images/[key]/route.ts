import { currentUser } from "@/lib/server/session";
import { readImage } from "@/lib/server/images";

/** Streams a recipe image from the private bucket to the signed-in owner. */
export async function GET(_request: Request, ctx: RouteContext<"/api/images/[key]">) {
  const user = await currentUser();
  if (!user) return new Response("Sign in to see images.", { status: 401 });
  const { key } = await ctx.params;
  try {
    const image = await readImage(String(user.id), key);
    if (!image) return new Response("Not found", { status: 404 });
    return new Response(image.body.transformToWebStream(), {
      headers: {
        "content-type": image.contentType,
        "cache-control": "private, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'",
      },
    });
  } catch (err) {
    if ((err as { name?: string }).name === "NoSuchKey") return new Response("Not found", { status: 404 });
    console.error(err);
    return new Response("Couldn't load the image.", { status: 500 });
  }
}
