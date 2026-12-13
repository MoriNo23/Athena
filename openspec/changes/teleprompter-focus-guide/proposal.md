# Proposal

## Why

El karaoke por palabra convence a medias: el subrayado que barre cada palabra obliga a perseguir el movimiento dentro de la página. La investigación de alternativas (LyricSync: guía por línea centrada; ViMusic: scroll animado a punto focal fijo; teleprompter profesional: scroll continuo con línea focal) converge en el mismo principio: **la guía es espacial, no un highlight que se persigue**. La cámara de Athena ya vuela con lerp continuo y sitúa lo activo al 40 % del alto; falta ofrecer esa banda como guía explícita, sin barrido.

## What Changes

- Nuevo ajuste «Guía de lectura»: `karaoke` (actual, por defecto) o `foco`.
- En `foco`: la palabra se sigue encendiendo entera, el barrido de subrayado se apaga, y aparecen dos marcas en los bordes a la altura de la banda focal (40 %), donde la cámara ya deposita lo activo.
- Persistencia completa como el resto de ajustes del teleprompter: store (migración a v18), `db/config.json` (config-file) y defaults del motor offline.
- Selector en el sheet de ajustes, junto al de títulos.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `teleprompter`: dos estilos de guía visual seleccionables; el foco fijo suprime el barrido y marca la banda de lectura.

## Impact

- `src/core/types.ts`, `src/lib/settings.ts`, `src/core/config-file.ts`, `public/athena-offline.js`
- `src/components/reader/TeleprompterOverlay.tsx`, `TeleprompterSettingsSheet.tsx`, `src/styles/globals.css`
- i18n es/en/pt; tests de migración y de config-file.
- Sin cambios de contrato API ni de esquema: el ajuste viaja dentro de `extras`/config existentes.
