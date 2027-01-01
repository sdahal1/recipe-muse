"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";

// No generated database types yet, so rows are typed at each call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: ReturnType<typeof createClient<any>> | undefined;

/**
 * The browser client for the Amplify Gen 3 backend. Call it only from browser code
 * (effects and event handlers), never while a page renders on the server.
 *
 * sessionStore 'cookie' keeps the session in a cookie on this site's own host, so the
 * server routes (/api/images, /api/uploads) can check who is signed in.
 */
export function backend() {
  if (!client) {
    client = createClient(
      process.env.AMPLIFY_BACKEND_URL!,
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
      { auth: { sessionStore: "cookie" } },
    );
  }
  return client;
}
