"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { AthenaPortico } from "@/components/brand/AthenaPortico";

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
    <main className="h-dvh grid place-items-center px-6">
      <div className="brutal-flat bg-card/40 px-6 py-14 text-center animate-fade-up w-full max-w-md">
        <AthenaPortico className="mx-auto mb-3 h-16 w-auto text-primary" />
        <p className="font-display text-3xl font-medium tracking-tight">Athena</p>
        <h2 className="font-display text-2xl font-medium mt-4">{t("lib.lockTitle")}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          {t("lib.lockBody")}
        </p>
        <form
          className="mx-auto mt-5 flex max-w-sm items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!loading) entrar();
          }}
        >
          <Input
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("lib.lockPlaceholder")}
            autoFocus
            aria-invalid={!!error}
            aria-describedby={error ? "login-error" : undefined}
          />
          <Button type="submit" disabled={loading || !password}>
            {t("lib.lockButton")}
          </Button>
        </form>
        {error && (
          <p id="login-error" role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
