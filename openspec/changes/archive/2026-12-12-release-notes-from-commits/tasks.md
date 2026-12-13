# Tasks

## 1. Script y test

- [x] 1.1 Crear `scripts/release-notes.mjs` con `buildReleaseNotes(subjects)` puro y el CLI que lee stdin; agrupar por prefijo, quitar `tipo(ámbito): `, conservar `(#N)` y caer en «Otros»/«Sin cambios registrados.».
- [x] 1.2 Añadir `tests/release-notes.test.ts` con agrupado, orden de secciones, quitado de prefijo, omisiones de docs/test/ci/build, prefijo desconocido e entrada vacía; `bun test` verde.

## 2. Workflow y plantilla

- [x] 2.1 En `.github/workflows/release.yml`, reemplazar la composición actual del cuerpo por `git log --pretty=format:'%s' "$PREV..HEAD" | node scripts/release-notes.mjs > release_body.md`, conservando el cálculo del tag anterior.
- [x] 2.2 Borrar `.github/release-template.md` y verificar que ningún otro paso lo referencia.

## 3. Documentación

- [x] 3.1 En `AGENTS.md`, anotar que el asunto del commit alimenta el release público y quitar la mención a la plantilla si existiera.

## 4. Verificación y publicación

- [x] 4.1 Probar el script con un rango real (`v2.1.13..v2.1.14`) y con un rango vacío; el markdown debe ser legible sin retoques a mano.
- [x] 4.2 Publicar junto al próximo cambio real con salto de parche (2.1.14 → 2.1.15), para no gastar un release de tooling suelto; (Hecho en PR #24: el cuerpo de v2.1.15 salió generado del historial sin retoques.) `bunx tsc --noEmit`, `bun run lint`, `bun test` y `bun run build` en verde.
