import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RAIZ = join(import.meta.dir, "..");
const SCRIPT = join(RAIZ, "scripts/release-publish.sh");

function entorno(extra: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "athena-release-"));
  mkdirSync(join(root, "scripts"), { recursive: true });
  mkdirSync(join(root, "dist-release"), { recursive: true });
  mkdirSync(join(root, "bin"), { recursive: true });
  copyFileSync(SCRIPT, join(root, "scripts/release-publish.sh"));
  chmodSync(join(root, "scripts/release-publish.sh"), 0o755);
  writeFileSync(join(root, "package.json"), '{"version":"2.1.99"}\n');
  writeFileSync(
    join(root, "scripts/release-notes.mjs"),
    "process.stdin.resume(); process.stdin.on('end', () => console.log('Notas de prueba'));\n"
  );
  writeFileSync(join(root, "dist-release/a.apk"), "apk");
  writeFileSync(join(root, "dist-release/b.deb"), "deb");

  const callLog = join(root, "calls.log");
  const git = join(root, "bin/git");
  writeFileSync(
    git,
    `#!/bin/sh
echo "git $*" >> "$CALL_LOG"
case "$1" in
  ls-remote) exit "\${FAKE_TAG_EXIT:-2}" ;;
  tag) exit 0 ;;
  merge-base) exit 0 ;;
  log) printf 'fix: demo\\n' ;;
esac
exit 0
`
  );
  chmodSync(git, 0o755);

  const gh = join(root, "bin/gh");
  writeFileSync(
    gh,
    `#!/bin/sh
echo "gh $*" >> "$CALL_LOG"
case "$1 $2" in
  "api --include")
    if [ "\${FAKE_RELEASE_LOOKUP_FAIL:-0}" = 1 ]; then
      printf 'HTTP/2.0 503 Service Unavailable\\n'
      exit 1
    fi
    if [ "\${FAKE_RELEASE_EXISTS:-0}" = 1 ]; then
      printf 'HTTP/2.0 200 OK\\n'
      exit 0
    fi
    printf 'HTTP/2.0 404 Not Found\\n'
    exit 1
    ;;
  "release create") exit "\${FAKE_CREATE_FAIL:-0}" ;;
  "release upload")
    if [ "\${FAKE_UPLOAD_SIGNAL:-0}" = 1 ]; then kill -TERM "$PPID"; fi
    exit "\${FAKE_UPLOAD_FAIL:-0}"
    ;;
  "release edit") exit 0 ;;
  "release delete") exit 0 ;;
esac
exit 0
`
  );
  chmodSync(gh, 0o755);

  return {
    root,
    callLog,
    env: {
      ...process.env,
      PATH: `${join(root, "bin")}:${process.env.PATH}`,
      GITHUB_REF: "refs/heads/main",
      GITHUB_SHA: "deadbeef",
      GITHUB_REPOSITORY: "MoriNo23/Athena",
      GH_TOKEN: "test-token",
      CALL_LOG: callLog,
      ...extra,
    },
  };
}

const ghCalls = (callLog: string): string[] =>
  readFileSync(callLog, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("gh "));

describe("scripts/release-publish.sh", () => {
  test("crea un borrador, sube todos los artefactos y publica al final", () => {
    const { root, callLog, env } = entorno();
    try {
      const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
        env,
        encoding: "utf8",
      });
      expect(r.status).toBe(0);
      const gh = ghCalls(callLog);
      expect(gh[0]).toContain("gh api --include repos/MoriNo23/Athena/releases/tags/v2.1.99");
      expect(gh[1]).toContain("gh release create v2.1.99");
      expect(gh[1]).toContain("--draft");
      expect(gh[1]).toContain("--target deadbeef");
      expect(gh[2]).toContain("gh release upload v2.1.99");
      expect(gh[2]).toContain("dist-release/a.apk");
      expect(gh[2]).toContain("dist-release/b.deb");
      expect(gh[3]).toContain("gh release edit v2.1.99");
      expect(gh[3]).toContain("--draft=false");
      expect(gh[3]).toContain("--latest");
      expect(gh.join("\n")).not.toContain("release delete");
      expect(gh.join("\n")).not.toContain("--clobber");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("si falla la subida borra el borrador y no publica", () => {
    const { root, callLog, env } = entorno({ FAKE_UPLOAD_FAIL: "1" });
    try {
      const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
        env,
        encoding: "utf8",
      });
      expect(r.status).not.toBe(0);
      const gh = ghCalls(callLog);
      expect(gh.some((line) => line.includes("gh release upload"))).toBe(true);
      expect(gh.some((line) => line.includes("gh release delete v2.1.99"))).toBe(true);
      expect(gh.some((line) => line.includes("--cleanup-tag"))).toBe(true);
      expect(gh.some((line) => line.includes("gh release edit"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("no crea nada si el tag o el release ya existen", () => {
    const casos: Array<Record<string, string>> = [
      { FAKE_TAG_EXIT: "0" },
      { FAKE_RELEASE_EXISTS: "1" },
    ];
    for (const extra of casos) {
      const { root, callLog, env } = entorno(extra);
      try {
        const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
          env,
          encoding: "utf8",
        });
        expect(r.status).not.toBe(0);
        expect(r.stderr + r.stdout).toContain("already exists");
        expect(ghCalls(callLog).some((line) => line.includes("gh release create"))).toBe(false);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  test("aborta si no puede verificar el tag o el release", () => {
    const casos: Array<Record<string, string>> = [
      { FAKE_TAG_EXIT: "128" },
      { FAKE_RELEASE_LOOKUP_FAIL: "1" },
    ];
    for (const extra of casos) {
      const { root, callLog, env } = entorno(extra);
      try {
        const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
          env,
          encoding: "utf8",
        });
        expect(r.status).not.toBe(0);
        expect(r.stderr + r.stdout).toContain("Could not verify");
        expect(ghCalls(callLog).some((line) => line.includes("gh release create"))).toBe(false);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  test("si falla la creación del borrador no intenta borrar nada", () => {
    const { root, callLog, env } = entorno({ FAKE_CREATE_FAIL: "1" });
    try {
      const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
        env,
        encoding: "utf8",
      });
      expect(r.status).not.toBe(0);
      const gh = ghCalls(callLog);
      expect(gh.some((line) => line.includes("gh release create"))).toBe(true);
      expect(gh.some((line) => line.includes("gh release delete"))).toBe(false);
      expect(gh.some((line) => line.includes("gh release edit"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("si lo cancelan durante la subida limpia el borrador pendiente", () => {
    const { root, callLog, env } = entorno({ FAKE_UPLOAD_SIGNAL: "1" });
    try {
      const r = spawnSync("bash", [join(root, "scripts/release-publish.sh")], {
        env,
        encoding: "utf8",
      });
      expect(r.status !== 0 || r.signal !== null).toBe(true);
      const gh = ghCalls(callLog);
      expect(gh.some((line) => line.includes("gh release delete v2.1.99"))).toBe(true);
      expect(gh.some((line) => line.includes("--cleanup-tag"))).toBe(true);
      expect(gh.some((line) => line.includes("gh release edit"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
