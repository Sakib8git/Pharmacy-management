import type { Metadata } from "next";
import { BrandMark } from "@/components/shared/brand-mark";
import { LoginForm } from "@/features/auth/login-form";
import { FirebaseLoginForm } from "@/features/auth/firebase-login-form";
import { DEMO_USERS } from "@/server/db/seed";
import { ROLE_LABELS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const firebase = process.env.AUTH_DRIVER === "firebase";
  const db = process.env.DB_DRIVER === "mongodb" ? "MongoDB Atlas" : "this machine";
  // Demo accounts are only listed in local development, never in production builds.
  const demo =
    process.env.NODE_ENV !== "production" && (process.env.AUTH_DRIVER ?? "local") === "local"
      ? DEMO_USERS.map((u) => ({ email: u.email, password: u.password, role: ROLE_LABELS[u.role], name: u.name }))
      : [];

  return (
    <div className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "22px 22px",
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-40 -bottom-40 size-[520px] rounded-full bg-sidebar-primary/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <BrandMark className="size-10" />
          <div>
            <div className="text-lg font-semibold text-sidebar-accent-foreground">MediLedger</div>
            <div className="text-xs text-sidebar-foreground/70">Pharmacy Management</div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl leading-tight font-semibold text-sidebar-accent-foreground">
            Every batch, every sale, every expiry — accounted for.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-foreground/80">
            Batch-level stock with first-expiry-first-out selling, expired stock locked out of the counter, and reports
            built from your real transactions.
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-sidebar-border pt-6 text-sm">
            {[
              ["FEFO", "batch allocation"],
              ["Audit", "trail on every change"],
              ["Roles", "for every counter"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="font-semibold text-sidebar-primary">{k}</dt>
                <dd className="mt-1 text-xs text-sidebar-foreground/70">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="relative text-xs text-sidebar-foreground/50">
          {firebase ? "Firebase sign-in" : "Local sign-in"} · data stored on {db}
        </p>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark className="size-9" />
            <span className="text-lg font-semibold">MediLedger</span>
          </div>
          <h2 className="text-2xl font-semibold">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">Use your pharmacy account to continue.</p>
          {firebase ? (
            <FirebaseLoginForm next={typeof next === "string" ? next : undefined} />
          ) : (
            <LoginForm next={typeof next === "string" ? next : undefined} demoAccounts={demo} />
          )}
        </div>
      </main>
    </div>
  );
}
