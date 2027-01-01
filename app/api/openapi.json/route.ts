// Public description of the ingest API, for building a Muse custom connector.
// It holds no data and no key: every call it describes still needs the bearer key.

function spec(origin: string) {
  const nullableString = { type: ["string", "null"] };
  const nullableNumber = { type: ["number", "null"] };
  return {
    openapi: "3.1.0",
    info: {
      title: "Recipe Box API",
      version: "1.0.0",
      description:
        "Adds recipes to a personal recipe box. Typical use: the owner saved a recipe post on Instagram or Facebook; " +
        "read the post (caption, comments, video transcript, images), extract the recipe, and POST it here. " +
        "Call GET /api/recipes?source_url=<post link> first, or just POST: a post already saved comes back as status 'duplicate'. " +
        "Nutrition facts are rarely in a post; if you estimate them, set nutrition.estimated to true.",
    },
    servers: [{ url: origin }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", description: "The recipe box's ingest key." } },
      schemas: {
        Nutrition: {
          type: "object",
          description: "Per serving. Leave out what you don't know.",
          properties: {
            serving_size: nullableString,
            calories: nullableNumber,
            protein_g: nullableNumber,
            carbs_g: nullableNumber,
            fat_g: nullableNumber,
            saturated_fat_g: nullableNumber,
            fiber_g: nullableNumber,
            sugar_g: nullableNumber,
            sodium_mg: nullableNumber,
            cholesterol_mg: nullableNumber,
            estimated: { type: ["boolean", "null"], description: "true if these numbers are estimates, not from the post." },
          },
        },
        NewRecipe: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", maxLength: 300, examples: ["Crispy Gochujang Chicken Thighs"] },
            description: { ...nullableString, description: "One or two sentences about the dish." },
            source: { type: "string", enum: ["instagram", "facebook", "manual", "other"], default: "other" },
            source_url: { ...nullableString, format: "uri", description: "Link to the saved post. Used to skip duplicates." },
            author: { ...nullableString, description: "Creator handle or page name, e.g. @halfbakedharvest." },
            image_urls: {
              type: "array",
              maxItems: 10,
              items: { type: "string", format: "uri" },
              description: "Public https image links (the post's photos or video thumbnail). The server copies them.",
            },
            images: {
              type: "array",
              maxItems: 10,
              description: "Images sent inline instead, as base64. Keep the whole request under 6 MB.",
              items: {
                type: "object",
                required: ["data"],
                properties: { data: { type: "string", contentEncoding: "base64" }, content_type: { type: "string" } },
              },
            },
            ingredients: {
              type: "array",
              items: { type: "string" },
              description: "One ingredient per item with its quantity, e.g. '2 tbsp gochujang'.",
            },
            instructions: { type: "array", items: { type: "string" }, description: "One step per item, in order." },
            servings: { ...nullableString, examples: ["4"] },
            prep_minutes: { type: ["integer", "null"], minimum: 0 },
            cook_minutes: { type: ["integer", "null"], minimum: 0 },
            meal_type: {
              ...nullableString,
              description: "One of: breakfast, lunch, dinner, appetizer, side, snack, dessert, drink, sauce, other.",
            },
            category: {
              ...nullableString,
              description: "A cook-facing group, e.g. 'Chicken mains', 'Soups & stews', 'Pasta, noodles & grains'. Reuse existing names (GET /api/recipes returns them).",
            },
            cuisine: { ...nullableString, examples: ["Korean"] },
            tags: { type: "array", maxItems: 30, items: { type: "string" }, examples: [["chicken", "air fryer", "spicy"]] },
            nutrition: { $ref: "#/components/schemas/Nutrition" },
            notes: { ...nullableString, description: "Anything else worth keeping, like tips from the creator." },
            caption: {
              ...nullableString,
              description: "The post's recipe text as-is. Send it when you couldn't split it into ingredients and instructions; don't invent quantities.",
            },
          },
        },
        Error: {
          type: "object",
          properties: { error: { type: "string" }, message: { type: "string" }, issues: { type: "array" } },
        },
      },
    },
    paths: {
      "/api/recipes": {
        get: {
          operationId: "listRecipes",
          summary: "List saved recipes (newest first)",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" }, description: "Part of a recipe name." },
            { name: "source_url", in: "query", schema: { type: "string" }, description: "A post link, to check for a duplicate." },
            { name: "limit", in: "query", schema: { type: "integer", default: 100, maximum: 500 } },
          ],
          responses: {
            "200": { description: "Recipes", content: { "application/json": { schema: { type: "object" } } } },
            "401": { description: "Missing or wrong key", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          },
        },
        post: {
          operationId: "addRecipe",
          summary: "Add a recipe",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/NewRecipe" } } } },
          responses: {
            "201": { description: "Created. image_errors lists any image that couldn't be copied; the recipe is saved anyway." },
            "200": { description: "Already saved (status 'duplicate'); nothing was added." },
            "400": { description: "Invalid fields; issues names each one", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
            "401": { description: "Missing or wrong key" },
          },
        },
      },
    },
  };
}

export async function GET(request: Request) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const origin = host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : new URL(request.url).origin;
  return Response.json(spec(origin));
}
