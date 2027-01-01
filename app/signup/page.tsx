"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth";
import { backend } from "@/lib/backend";

const MESSAGES: Record<string, string> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for the password.",
  INVALID_EMAIL: "That doesn't look like an email address.",
};

export default function SignUpPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    setBusy(true);
    setError("");
    const { data, error } = await backend().auth.signUp.email({
      email,
      password: String(form.get("password")),
      name: String(form.get("name")).trim() || email.split("@")[0],
    });
    setBusy(false);
    if (error) {
      setError(
        MESSAGES[error.code ?? ""] ??
          (error.status === 0 ? "Can't reach the server. Check your connection." : "Couldn't create the account. Try again."),
      );
      return;
    }
    // No confirmation email: sign-up returns a session, so go straight in.
    if (data?.session) router.replace("/");
    else router.replace("/login");
  }

  return (
    <AuthCard title="Create your recipe box">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input className="input" id="name" name="name" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
          <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
        </div>
        {error && <p className="text-sm text-tomato">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Already have one? <Link href="/login" className="text-tomato underline">Sign in</Link>
      </p>
    </AuthCard>
  );
}
