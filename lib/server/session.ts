import { cookies } from "next/headers";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";

/** The signed-in user for this request (from the browser client's session cookie), or null. */
export async function currentUser() {
  const auth = createServerAuth({
    baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    cookies: await cookies(),
  });
  const { data, error } = await auth.getUser();
  if (error) console.warn("session check failed:", error.code ?? error.message);
  return data?.user ?? null;
}
