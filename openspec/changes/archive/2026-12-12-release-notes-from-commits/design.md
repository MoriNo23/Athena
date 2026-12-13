# Design

## Intent

Que el cuerpo de cada release se describa solo. Hoy toda la información existe —los commits— pero el workflow publica una plantilla vacía y una lista cruda. El release es la puerta pública del repo y no puede salir en blanco.

## Goals

- Cuerpo generado desde los commits entre el tag anterior y `HEAD`, agrupado por tipo Conventional Commits, con títulos de sección en español.
- Nunca vacío: un rango sin commits o asuntos sin prefijo todavía producen un cuerpo legible.
- Cero dependencias nuevas, sin red ni secretos: Node puro, el que ya tiene el runner.
- La lógica de agrupado queda testeada.

## Non-goals

- Titular editorial («Los títulos ya no se saltan»): no hay fuente de datos para inventarlo; se sigue escribiendo a mano cuando se quiera.
- Traducir los asuntos de commit: los bullets quedan en inglés (regla de la casa para commits).
- Notas para consumidores de una API pública: no existe tal API.
- Sustituir el pulido manual de una release importante: el cuerpo generado es el suelo, no el techo.

## Approaches

- **A — Derivar del historial de commits (elegida).** Un script lee `git log`, clasifica por prefijo y emite secciones. Sin disciplina nueva: el squash ya deja el título del PR como asunto.
- **B — Nota curada por PR.** Cada PR añade una línea en español a un directorio de fragmentos. Rechazada: los pushes de Dependabot —justo el caso que falló— nunca la traerían, y sin un check obligatorio el vacío vuelve a los pocos días; el problema se muda, no se resuelve.
- **C — Híbrido.** A como base y, si el PR trae una línea `Release note:` en el cuerpo, anteponerla como destacado. Aplazada: no cambia nada de A y se puede sumar después al mismo script.
- Rechazado: generar las notas con un LLM en CI (secreto, red y resultados distintos por run).

## Design

- `scripts/release-notes.mjs` expone `buildReleaseNotes(subjects)` (función pura, testeable) y un CLI que lee stdin y escribe el markdown en stdout. Escribirlo en `.mjs` evita añadir Bun al job de `publish`, que hoy solo usa Node.
- Clasificación por `^(tipo)(\(ámbito\))?!?: descripción`:
  - `feat` → **Novedades**
  - `fix` → **Correcciones**
  - `perf`, `refactor` → **Mejoras**
  - `chore` (dependencias incluidas) → **Mantenimiento**
  - `docs`, `test`, `ci`, `build` → se omiten
  - prefijo desconocido o sin prefijo → **Otros** (nada desaparece en silencio)
- El bullet quita el prefijo `tipo(ámbito): ` y conserva el `(#N)` final para que GitHub enlace la PR; un asunto sin prefijo pasa intacto y un tipo desconocido conserva el asunto entero en «Otros», para que el error se vea.
- Sin resultados (por ejemplo, un push solo de docs) imprime «Sin cambios registrados.».
- El workflow conserva el cálculo actual del tag anterior (con comprobación de ancestro) y solo cambia el cuerpo: `git log … | node scripts/release-notes.mjs > release_body.md`.
- Se borra `.github/release-template.md`; sin plantilla no hay placeholder que rellenar.
- Test en `tests/release-notes.test.ts`: agrupado, orden de secciones, quitado del prefijo, omisiones, prefijo desconocido y entrada vacía.
- `AGENTS.md`: el asunto del commit alimenta el release público; se escribe pensando en quien lo lee.

## Decisions already taken

- Enfoque A descartando B y C (aprobado por la dueña).
- Títulos de sección en español; bullets en el idioma del commit.

## Left to the builder

- Forma exacta del CLI (argumentos, si algún día acepta un rango en vez de stdin).
- Cuándo sumar C.
- El salto de versión al publicar: entra junto al próximo cambio real, no en un release de tooling suelto.
