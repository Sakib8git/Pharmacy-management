"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Loader2, LogIn, ShieldCheck } from "lucide-react";
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firebaseAuthMessage, getFirebaseClientAuth, isFirebaseClientConfigured } from "@/lib/firebase-client";
import { loginWithFirebase } from "./actions";
import { useT } from "@/i18n/client";

export function FirebaseLoginForm({ next }: { next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  const t = useT();

  if (!isFirebaseClientConfigured()) {
    return (
      <p role="alert" className="mt-8 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
        Firebase sign-in is enabled on the server, but the Firebase web config (NEXT_PUBLIC_FIREBASE_*) is missing. Add it to .env.local and restart.
      </p>
    );
  }

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    startTransition(async () => {
      const auth = getFirebaseClientAuth();
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const idToken = await cred.user.getIdToken();
        // The server verifies the token and sets our session cookie, then redirects.
        const res = await loginWithFirebase(idToken, email, next);
        if (res?.error) setError(res.error);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (!code?.startsWith("auth/")) console.error(err);
        setError(firebaseAuthMessage(code));
      } finally {
        await signOut(auth).catch(() => undefined);
      }
    });
  };

  const resetPassword = () => {
    setError(null);
    setNotice(null);
    const email = emailRef.current?.value.trim();
    if (!email) {
      setError(firebaseAuthMessage("auth/missing-email"));
      emailRef.current?.focus();
      return;
    }
    startTransition(async () => {
      try {
        await sendPasswordResetEmail(getFirebaseClientAuth(), email);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === "auth/network-request-failed" || code === "auth/too-many-requests") {
          setError(firebaseAuthMessage(code));
          return;
        }
      }
      // Same message whether or not the account exists (no account enumeration).
      setNotice(`If an account exists for ${email}, a password reset link has been sent.`);
    });
  };

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email">{t("login.email")}</Label>
        <Input ref={emailRef} id="email" name="email" type="email" autoComplete="username" required className="h-10" />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t("login.password")}</Label>
          <button type="button" onClick={resetPassword} disabled={pending} className="text-xs text-primary hover:underline disabled:opacity-50">
            {t("login.forgot")}
          </button>
        </div>
        <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-10" />
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      {notice && (
        <p className="flex items-start gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          {notice}
        </p>
      )}
      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
        {t("login.submit")}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5" /> {t("login.securedByFirebase")}
      </p>
    </form>
  );
}
