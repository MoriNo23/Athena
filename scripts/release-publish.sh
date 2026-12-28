#!/usr/bin/env bash
# Publica una release inmutable desde main: verifica que el tag/release no
# exista, crea un borrador, sube los artefactos y solo entonces lo publica.
# Si algo falla antes de publicar, borra el borrador y su tag.
set -euo pipefail

ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
cd "$ROOT"

: "${GITHUB_REF:?Falta GITHUB_REF}"
: "${GITHUB_SHA:?Falta GITHUB_SHA}"
: "${GITHUB_REPOSITORY:?Falta GITHUB_REPOSITORY}"

if [ "$GITHUB_REF" != "refs/heads/main" ]; then
  echo "::error::Run Athena Release from main, not ${GITHUB_REF}." >&2
  exit 1
fi

VERSION="$(jq -r .version package.json)"
TAG="v${VERSION}"

set +e
git ls-remote --exit-code --tags origin "refs/tags/${TAG}" >/dev/null 2>&1
TAG_RC=$?
set -e
case "$TAG_RC" in
  0)
    echo "::error::Tag ${TAG} already exists. Bump package.json before releasing." >&2
    exit 1
    ;;
  2) ;;
  *)
    echo "::error::Could not verify tag ${TAG} (git ls-remote exit ${TAG_RC})." >&2
    exit 1
    ;;
esac

set +e
RELEASE_LOOKUP="$(gh api --include "repos/${GITHUB_REPOSITORY}/releases/tags/${TAG}" 2>&1)"
RELEASE_RC=$?
set -e
if [ "$RELEASE_RC" -eq 0 ]; then
  echo "::error::Release ${TAG} already exists and will not be overwritten." >&2
  exit 1
fi
if ! printf '%s\n' "$RELEASE_LOOKUP" | grep -qE '^HTTP/[0-9.]+ 404'; then
  echo "::error::Could not verify release ${TAG} (gh api exit ${RELEASE_RC})." >&2
  exit 1
fi

# Notas desde el tag anterior; el tag nuevo se crea con el borrador al publicar.
PREV="$(git tag --sort=-creatordate | grep '^v' | grep -v "^${TAG}\$" | head -1 || true)"
if [ -n "$PREV" ] && git merge-base --is-ancestor "$PREV" HEAD; then
  git log --pretty=format:'%s' "${PREV}..HEAD" | node scripts/release-notes.mjs > release_body.md
else
  git log --pretty=format:'%s' HEAD | node scripts/release-notes.mjs > release_body.md
fi

ls -la dist-release

BORRADOR=0
PUBLICADA=0
limpiar_borrador() {
  local estado=$?
  if [ "$BORRADOR" = 1 ] && [ "$PUBLICADA" = 0 ]; then
    echo "Limpiando borrador no publicado ${TAG}..." >&2
    gh release delete "$TAG" --repo "$GITHUB_REPOSITORY" --yes --cleanup-tag >/dev/null 2>&1 || true
  fi
  return "$estado"
}
trap limpiar_borrador EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

gh release create "$TAG" --repo "$GITHUB_REPOSITORY" \
  --draft --target "$GITHUB_SHA" --title "Athena ${TAG}" --notes-file release_body.md
BORRADOR=1

gh release upload "$TAG" dist-release/* --repo "$GITHUB_REPOSITORY"
gh release edit "$TAG" --repo "$GITHUB_REPOSITORY" --draft=false --latest
PUBLICADA=1

echo "Release ${TAG} published with $(ls dist-release | wc -l) artifacts"
