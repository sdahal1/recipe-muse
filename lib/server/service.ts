import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

// SERVER CODE ONLY. These clients sign with the deployment's AWS role and act as
// service_role, which bypasses row level security. Never import this from a client component.

const backendUrl = () => process.env.AMPLIFY_BACKEND_URL!;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: ReturnType<typeof createClient<any>> | undefined;
export function serviceDb() {
  db ??= createClient(backendUrl(), { awsCredentialsProvider: fromNodeProviderChain() });
  return db;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let cachedOwnerId: string | undefined;

/**
 * The single owner's user id. With OWNER_EMAIL set, the user with that email;
 * otherwise the only user the backend has (sign-up is disabled, so that's the owner).
 */
export async function ownerId(): Promise<string> {
  if (cachedOwnerId) return cachedOwnerId;
  const admin = createServerAdmin({ baseUrl: `${backendUrl()}/auth` });
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const { data, error } = await admin.listUsers(
    email ? { limit: 50, search: { field: "email", value: email } } : { limit: 2 },
  );
  if (error) {
    console.error("listUsers failed:", error);
    throw new HttpError(503, "owner_lookup_failed", "Couldn't look up the recipe box owner. Try again shortly.");
  }
  const users = email
    ? data.users.filter((u) => String(u.email ?? "").toLowerCase() === email)
    : data.users;
  if (users.length === 0) {
    throw new HttpError(503, "no_owner", "The recipe box has no owner account yet.");
  }
  if (users.length > 1) {
    throw new HttpError(500, "ambiguous_owner", "Several accounts exist; set OWNER_EMAIL on the app.");
  }
  cachedOwnerId = String(users[0].id);
  return cachedOwnerId;
}

/** Checks `Authorization: Bearer <RECIPE_INGEST_KEY>` in constant time. */
export function checkIngestKey(request: Request) {
  const expected = process.env.RECIPE_INGEST_KEY;
  if (!expected) {
    throw new HttpError(503, "not_configured", "The ingest key isn't configured on the server.");
  }
  const header = request.headers.get("authorization") ?? "";
  const given = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!given || !timingSafeEqual(a, b)) {
    throw new HttpError(401, "unauthorized", "Missing or wrong API key. Send Authorization: Bearer <key>.");
  }
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return Response.json({ error: err.code, message: err.message }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: "internal_error", message: "Something went wrong on the server." }, { status: 500 });
}
