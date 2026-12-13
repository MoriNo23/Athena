# Tasks

## 1. Ajuste y persistencia

- [x] 1.1 `guideStyle: "karaoke" | "foco"` en `TeleprompterSettings` (default karaoke) y en los defaults de `config-file.ts` y del motor offline.
- [x] 1.2 Saneado en `teleprompterMigrado` + salto de persistencia a v18; espejo en el saneado de config-file.

## 2. UI y estilo

- [x] 2.1 Radiogrupo «Guía de lectura» en `TeleprompterSettingsSheet` + claves i18n es/en/pt.
- [x] 2.2 `data-guide` en el overlay y marcas `.tp-focus-marker` en modo foco; CSS: sin barrido en foco, marcas al 40 %, fuera con inmersión.

## 3. Tests

- [x] 3.1 Migración v17→v18 en `settings.test.ts` y casos en `config-file.test.ts`; suite completa en verde.

## 4. Verificación y publicación

- [x] 4.1 `bunx tsc --noEmit`, `bun run lint`, `bun test`, `bun run build` en verde.
- [x] 4.2 Humo en escritorio (Brave): foco muestra marcas al 40 % y apaga el barrido; karaoke intacto; captura. (Medido: markerTopPct=38; palabra de cuerpo «perseguir:» display:none en foco; selector del sheet cambia en vivo.)
- [x] 4.3 Humo en APK (AVD): mismo recorrido por CDP. (sheet→foco: markers=2, barrido none, persistido guideStyle=foco y vivo tras relanzar la app.)
- [x] 4.4 Subir a 2.1.21, PR, merge y verificar release. (PR #30 mergeada; v2.1.21 con 4 artefactos y boot-check del AppImage en verde.)
