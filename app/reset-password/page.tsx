"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth";
import { backend } from "@/lib/backend";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // The token is only in the browser URL; reading it after hydration avoids a mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(new URLSearchParams(window.location.search).get("token"));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError("");
    const { error } = await backend().auth.resetPassword({ token: token!, newPassword });
    setBusy(false);
    if (error) {
      setError(
        error.code === "PASSWORD_TOO_SHORT"
          ? "Use at least 8 characters."
          : "That link has expired or was already used. Request a new one.",
      );
      return;
    }
    router.replace("/login");
  }

  return (
    <AuthCard title="Choose a password">
      {token === undefined ? null : token === null ? (
        <p className="text-sm">
          This page needs the link from your email.{" "}
          <Link href="/forgot-password" className="text-tomato underline">Request one</Link>.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="password">New password</label>
            <input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
          </div>
          <div>
            <label className="label" htmlFor="confirm">Confirm it</label>
            <input className="input" id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required />
          </div>
          {error && <p className="text-sm text-tomato">{error}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        </form>
      )}
    </AuthCard>
  );
}
