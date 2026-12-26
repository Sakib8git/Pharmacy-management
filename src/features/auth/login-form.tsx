"use client";

import { useActionState, useRef } from "react";
import { AlertCircle, Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, type LoginState } from "./actions";
import { useT } from "@/i18n/client";

interface DemoAccount {
  email: string;
  password: string;
  role: string;
  name: string;
}

export function LoginForm({ next, demoAccounts }: { next?: string; demoAccounts: DemoAccount[] }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const t = useT();

  const fill = (a: DemoAccount) => {
    if (emailRef.current) emailRef.current.value = a.email;
    if (passwordRef.current) passwordRef.current.value = a.password;
    passwordRef.current?.form?.requestSubmit();
  };

  return (
    <>
      <form action={action} className="mt-8 space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("login.email")}</Label>
          <Input ref={emailRef} id="email" name="email" type="email" autoComplete="username" defaultValue={state.email} required className="h-10" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t("login.password")}</Label>
          <Input ref={passwordRef} id="password" name="password" type="password" autoComplete="current-password" required className="h-10" />
        </div>
        {state.error && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        )}
        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
          {t("login.submit")}
        </Button>
      </form>

      {demoAccounts.length > 0 && (
        <div className="mt-10">
          <div className="mb-3 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("login.demo")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {demoAccounts.map((a) => (
              <button
                key={a.email}
                type="button"
                onClick={() => fill(a)}
                disabled={pending}
                className="rounded-lg border bg-card px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-50"
              >
                <div className="text-sm font-medium">{a.role}</div>
                <div className="truncate text-xs text-muted-foreground">{a.email}</div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">{t("login.demoHint")}</p>
        </div>
      )}
    </>
  );
}
