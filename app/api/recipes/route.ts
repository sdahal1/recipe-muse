import { checkIngestKey, errorResponse, HttpError, ownerId, serviceDb } from "@/lib/server/service";
import { ingestSchema, normalizeSourceUrl } from "@/lib/server/ingest-schema";
import { downloadImage, MAX_IMAGE_BYTES, storeImage } from "@/lib/server/images";

// The API Muse calls. Both methods need `Authorization: Bearer <RECIPE_INGEST_KEY>`.
// Writes go through service_role (server only), with owner_id set to the owner's account.

function siteOrigin(request: Request) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : new URL(request.url).origin;
}

/** GET /api/recipes?q=&source_url= : a short list, so Muse can check what's already saved. */
export async function GET(request: Request) {
  try {
    checkIngestKey(request);
    const owner = await ownerId();
    const params = new URL(request.url).searchParams;
    let query = serviceDb()
      .from("recipes")
      .select("id, name, source, source_url, category, meal_type, cuisine, tags, created_at")
      .eq("owner_id", owner)
      .order("created_at", { ascending: false })
      .limit(Math.min(Number(params.get("limit")) || 100, 500));
    const q = params.get("q")?.trim();
    if (q) query = query.ilike("name", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    const sourceUrl = params.get("source_url");
    if (sourceUrl) query = query.eq("source_url", normalizeSourceUrl(sourceUrl) ?? sourceUrl);
    const { data, error } = await query;
    if (error) throw new HttpError(502, "database_error", error.message);
    const origin = siteOrigin(request);
    return Response.json({
      recipes: (data ?? []).map((r: { id: number }) => ({ ...r, url: `${origin}/recipes/${r.id}` })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/recipes : add one recipe. A post already saved (same source_url) is not added again. */
export async function POST(request: Request) {
  try {
    checkIngestKey(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, "invalid_json", "The request body must be JSON.");
    }
    const parsed = ingestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          error: "invalid_recipe",
          message: "Some fields are missing or invalid.",
          issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
        { status: 400 },
      );
    }
    const input = parsed.data;
    const owner = await ownerId();
    const db = serviceDb();
    const origin = siteOrigin(request);
    const sourceUrl = normalizeSourceUrl(input.source_url);

    if (sourceUrl) {
      const { data: existing, error } = await db
        .from("recipes")
        .select("id")
        .eq("owner_id", owner)
        .eq("source_url", sourceUrl)
        .maybeSingle();
      if (error) throw new HttpError(502, "database_error", error.message);
      if (existing) {
        return Response.json({
          status: "duplicate",
          message: "This post is already in the recipe box.",
          id: existing.id,
          url: `${origin}/recipes/${existing.id}`,
        });
      }
    }

    // Copy images into our own bucket: Instagram/Facebook CDN links expire.
    const imageKeys: string[] = [];
    const imageErrors: { index: number; message: string }[] = [];
    const images = [...input.image_urls.map((url) => ({ url })), ...input.images].slice(0, 10);
    for (const [index, img] of images.entries()) {
      try {
        let bytes: Uint8Array;
        if ("url" in img) {
          bytes = await downloadImage(img.url);
        } else {
          const b64 = img.data.replace(/^data:[^;]+;base64,/, "");
          bytes = new Uint8Array(Buffer.from(b64, "base64"));
          if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("image is larger than 8 MB");
        }
        imageKeys.push(await storeImage(owner, bytes));
      } catch (e) {
        imageErrors.push({ index, message: e instanceof Error ? e.message : String(e) });
      }
    }

    const row = {
      owner_id: owner,
      name: input.name,
      description: input.description,
      source: input.source,
      source_url: sourceUrl,
      author: input.author,
      image_keys: imageKeys,
      ingredients: input.ingredients,
      instructions: input.instructions,
      servings: input.servings,
      prep_minutes: input.prep_minutes,
      cook_minutes: input.cook_minutes,
      meal_type: input.meal_type,
      category: input.category,
      cuisine: input.cuisine,
      tags: input.tags,
      nutrition: input.nutrition,
      notes: input.notes,
      caption: input.caption,
    };
    const { data, error } = await db.from("recipes").insert(row).select("id").single();
    if (error) {
      if (error.code === "23505") {
        throw new HttpError(409, "duplicate", "This post is already in the recipe box.");
      }
      throw new HttpError(502, "database_error", error.message);
    }
    return Response.json(
      {
        status: "created",
        id: data.id,
        url: `${origin}/recipes/${data.id}`,
        images_stored: imageKeys.length,
        image_errors: imageErrors,
      },
      { status: 201 },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
