"use client";

import { useSyncExternalStore } from "react";
import pkg from "../../package.json";

const STORAGE_KEY = "athena-telemetry-enabled";
type Props = Record<string, string | number | boolean>;
const listeners = new Set<() => void>();

function readEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

/**
 * Opt-in usage telemetry for the web app. Events are anonymous counters and
 * labels (screen names, formats, durations) and are stored on the user's own
 * Athena server; book titles, text, paths and free-form content are never sent.
 * Disabled by default.
 */
export function logTelemetry(event: string, props: Props = {}) {
  if (!readEnabled()) return;
  try {
    const body = JSON.stringify({
      app: "athena-web",
      version: pkg.version,
      platform: "web",
      events: [{ event, props, at: Date.now() }],
    });
    void fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Telemetry is best-effort and must never interrupt reading.
  }
}

export function useTelemetryEnabled(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, readEnabled, () => false);
  const setEnabled = (value: boolean) => {
    if (!value) logTelemetry("telemetry_disabled");
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
    } catch {
      // private mode: keep the in-memory toggle usable
    }
    notify();
    if (value) logTelemetry("telemetry_enabled");
  };
  return [enabled, setEnabled];
}
