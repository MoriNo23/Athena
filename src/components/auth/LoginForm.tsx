"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { AthenaMark } from "@/components/brand/AthenaMark";

/**
 * Formulario de la puerta real /login (era LockGate del change auth-api):
 * envía el login y avanza al destino validado (el `next` ya vino saneado de
 * core/destino.ts en login-main.tsx — sin router de framework, es una SPA).
 */
export function LoginForm({ destino }: { destino: string }) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = t("login.title");
  }, [t]);

  const entrar = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.replace(destino);
        return;
      }
      setError(t(res.status === 429 ? "lib.lockRateLimit" : "lib.lockError"));
    } catch {
      setError(t("lib.lockError"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="editorial-login">
      <section className="flex min-h-0 flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center gap-3">
          <AthenaMark className="h-8 w-8 shrink-0 text-foreground" />
          <span className="editorial-label">Athena</span>
        </div>

        <div className="max-w-md py-10">
          <h1 className="editorial-title !text-[clamp(3.5rem,7vw,6.5rem)]">{t("lib.lockTitle")}</h1>
          <p className="mt-6 max-w-sm font-serif-editorial text-lg leading-snug text-muted-foreground">
            {t("lib.lockBody")}
          </p>
          <form
            className="mt-8 flex max-w-sm flex-col gap-3 sm:flex-row sm:items-stretch"
            onSubmit={(e) => {
              e.preventDefault();
              if (!loading) entrar();
            }}
          >
            <Label htmlFor="login-password" className="sr-only">
              {t("lib.lockPlaceholder")}
            </Label>
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("lib.lockPlaceholder")}
              autoFocus
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
              className="h-11 flex-1"
            />
            <Button type="submit" className="h-11 px-6" disabled={loading || !password}>
              {t("lib.lockButton")}
            </Button>
          </form>
          {error && (
            <p id="login-error" role="alert" className="mt-4 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <p className="editorial-meta text-muted-foreground">
          ATHENA / LOCAL-FIRST READING
        </p>
      </section>

      <figure className="editorial-photo relative hidden min-h-0 overflow-hidden lg:block">
        <img
          src="/editorial/athena-bust.jpg"
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[50%_22%]"
          loading="eager"
          decoding="async"
        />
      </figure>
    </main>
  );
}
