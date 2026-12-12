# Proposal

## Why

Cada push a `main` publica un release, y el `publish` de `.github/workflows/release.yml` compone el cuerpo copiando `.github/release-template.md` tal cual. Esa plantilla son secciones con bullets vacíos, así que el release nace vacío por construcción: `v2.1.14` salió como esqueleto y hubo que reescribirlo a mano. Además, el "Commits incluidos" crudo duplica lo que deberían decir las propias notas.

Las notas tienen que salir de una fuente dinámica que exista siempre. La única que cumple eso es el historial de commits: la casa ya exige Conventional Commits y el merge squash deja el título del PR como asunto del commit.

## What Changes

- Nuevo `scripts/release-notes.mjs`: recibe los asuntos de commit por stdin (`git log --pretty=%s <tag-anterior>..HEAD`) y emite el markdown del release agrupado por tipo.
- El paso `publish` del workflow de release deja de catar la plantilla y llama al script; el bloque `## Commits incluidos` desaparece (las secciones agrupadas lo reemplazan).
- Se borra `.github/release-template.md`.
- Test del agrupado y del saneado en `tests/release-notes.test.ts`.
- `AGENTS.md` documenta que el asunto del commit es texto público del release.

No cambia el comportamiento del producto: es tooling de release, sin delta de spec (`.openspec.yaml` lleva `skip_specs: true`).

## Capabilities

### New Capabilities

None: no cambia comportamiento del producto.

### Modified Capabilities

None.

## Impact

- `scripts/release-notes.mjs`, `tests/release-notes.test.ts`
- `.github/workflows/release.yml`, `.github/release-template.md` (se borra)
- `AGENTS.md`
