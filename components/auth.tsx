"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { backend } from "@/lib/backend";

/** Renders its children only for a signed-in user; sends everyone else to /login. */
export function RequireOwner({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "in" | "out">("checking");

  useEffect(() => {
    let cancelled = false;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (cancelled) return;
        if (data.session?.user) setState("in");
        else {
          setState("out");
          router.replace("/login");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (state !== "in") {
    return <p className="p-10 text-center text-muted">Checking sign-in…</p>;
  }
  return <>{children}</>;
}

export function Header({ children }: { children?: ReactNode }) {
  const router = useRouter();
  async function signOut() {
    await backend().auth.signOut();
    router.replace("/login");
  }
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="font-serif text-2xl font-semibold tracking-tight text-ink">
          Recipe Box
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {children}
          <button onClick={signOut} className="text-sm text-muted hover:text-tomato">
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-paper p-8 shadow-sm">
        <p className="font-serif text-3xl font-semibold">Recipe Box</p>
        <h1 className="mt-1 mb-6 text-muted">{title}</h1>
        {children}
      </div>
    </main>
  );
}
