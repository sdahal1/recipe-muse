"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth";
import { backend } from "@/lib/backend";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match.",
};

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const { error } = await backend().auth.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) {
      setError(
        MESSAGES[error.code ?? ""] ??
          (error.status === 0 ? "Can't reach the server. Check your connection." : "Couldn't sign in. Try again."),
      );
      return;
    }
    router.replace("/");
  }

  return (
    <AuthCard title="Sign in to your recipes">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {error && <p className="text-sm text-tomato">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-6 text-sm text-muted">
        New here? <Link href="/signup" className="text-tomato underline">Create an account</Link>
      </p>
      <p className="mt-2 text-sm text-muted">
        <Link href="/forgot-password" className="underline hover:text-tomato">Forgot your password?</Link>
      </p>
    </AuthCard>
  );
}
