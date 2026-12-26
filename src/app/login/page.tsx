import type { Metadata } from "next";
import { BrandMark } from "@/components/shared/brand-mark";
import { LoginForm } from "@/features/auth/login-form";
import { FirebaseLoginForm } from "@/features/auth/firebase-login-form";
import { DEMO_USERS } from "@/server/db/seed";
import { getT } from "@/i18n/server";
import { LanguageSwitch } from "@/i18n/client";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const t = await getT();
  const firebase = process.env.AUTH_DRIVER === "firebase";
  const db = process.env.DB_DRIVER === "mongodb" ? "MongoDB Atlas" : "this machine";
  // Demo accounts are only listed in local development, never in production builds.
  const demo =
    process.env.NODE_ENV !== "production" && (process.env.AUTH_DRIVER ?? "local") === "local"
      ? DEMO_USERS.map((u) => ({ email: u.email, password: u.password, role: t(`roles.${u.role}`), name: u.name }))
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
            <div className="text-xs text-sidebar-foreground/70">{t("login.tagline")}</div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl leading-tight font-semibold text-sidebar-accent-foreground">
            {t("login.headline")}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-foreground/80">
            {t("login.intro")}
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-sidebar-border pt-6 text-sm">
            {[
              ["FEFO", t("login.feature1")],
              ["Audit", t("login.feature2")],
              ["Roles", t("login.feature3")],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="font-semibold text-sidebar-primary">{k}</dt>
                <dd className="mt-1 text-xs text-sidebar-foreground/70">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="relative text-xs text-sidebar-foreground/50">
          {firebase ? t("login.footerFirebase") : t("login.footerLocal")} · {t("login.dataOn", { where: db })}
        </p>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark className="size-9" />
            <span className="text-lg font-semibold">MediLedger</span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold">{t("login.title")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("login.subtitle")}</p>
            </div>
            <LanguageSwitch />
          </div>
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
