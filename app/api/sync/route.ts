import { currentUser } from "@/lib/server/session";
import { errorResponse, HttpError, ownerId } from "@/lib/server/service";
import { syncRecipeFile } from "@/lib/server/recipe-sync";

/**
 * POST /api/sync : loads data/recipes.json from this deployment into the owner's box.
 * The home page calls it on load; it only does work when the file has something new.
 * Only the owner's session can run it; other accounts get { status: "not_owner" }.
 */
export async function POST() {
  try {
    const user = await currentUser();
    if (!user) throw new HttpError(401, "unauthorized", "Sign in first.");
    let owner: string;
    try {
      owner = await ownerId();
    } catch (err) {
      if (err instanceof HttpError && err.code === "no_owner") return Response.json({ status: "no_owner" });
      throw err;
    }
    if (String(user.id) !== owner) return Response.json({ status: "not_owner" });
    const result = await syncRecipeFile(owner);
    if (result.invalid.length) console.warn("sync: invalid entries", JSON.stringify(result.invalid).slice(0, 2000));
    return Response.json({ status: "ok", ...result });
  } catch (err) {
    return errorResponse(err);
  }
}
