"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth";
import { backend } from "@/lib/backend";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setBusy(true);
    setError("");
    const { error } = await backend().auth.requestPasswordReset({
      email,
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      setError(error.status === 0 ? "Can't reach the server. Check your connection." : "Couldn't send the email. Try again in a minute.");
      return;
    }
    setSent(true);
  }

  return (
    <AuthCard title="Set or reset your password">
      {sent ? (
        <p className="text-sm">
          If that email has an account, a <strong>Reset your password</strong> email is on its way. Open the link in it to
          choose a password. It can take a minute, and may land in spam.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {error && <p className="text-sm text-tomato">{error}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? "Sending…" : "Email me a link"}</button>
        </form>
      )}
      <p className="mt-6 text-sm">
        <Link href="/login" className="text-tomato underline">Back to sign in</Link>
      </p>
    </AuthCard>
  );
}
