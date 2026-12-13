# Tasks

## 1. Core: palabras

- [x] 1.1 Añadir `teleprompterWordRanges(text)` (índices de carácter, espacio final incluido) en `src/core/teleprompter.ts`, sin tocar `buildTeleprompterStream`.
- [x] 1.2 Tests en `src/core/teleprompter.test.ts`: comillas y puntuación pegadas, palabras de una letra, espacios iniciales/finales, texto vacío y caracteres fuera del BMP.

## 2. Overlay y pintado

- [x] 2.1 Renderizar `.tp-w` envolviendo los `.tp-ch` en `TeleprompterOverlay.tsx` con la misma segmentación que el core (los índices de carácter no cambian).
- [x] 2.2 En `use-teleprompter-player.ts`, pintar por palabra: la activa en `.now` con su `--tp-word-ms`, las letras ya leídas en `.on`; rebobinar y completar página apagan el barrido sin animación.
- [x] 2.3 Mantener altas las letras ya leídas dentro de la línea y la calibración de contraste (0,55 / 0,68) del texto pendiente.

## 3. Estilo

- [x] 3.1 En `globals.css`: estado `.tp-w.now` con barrido `::before` y `transform: scaleX` en `--tp-word-ms`; sin `background-clip: text` ni `filter` (parpadeo del WebView).
- [x] 3.2 `prefers-reduced-motion`, modo instantáneo y `.tp-block-h` sin barrido por palabra.

## 4. Verificación y publicación

- [x] 4.1 `bunx tsc --noEmit`, `bun run lint`, `bun test` y `bun run build` en verde.
- [x] 4.2 Humo en escritorio (Brave): la palabra se enciende completa (off: 0 en cada palabra medida a 4 pal/s), el barrido dura lo esperado (duración CSS = unidades de la palabra, p. ej. «teleprompter» 542 ms) y se detiene en la puntuación (con coma 542 ms, punto 708 ms); captura y consola sin errores.
- [x] 4.3 Humo en APK (AVD): palabra completa y barrido por CDP (off: 0, transición de letra `none`); pausa congela el barrido (transform idéntico 0.984066 tras 2 s); fin de página apaga `.now` (341/341, sin huérfano); título sin barrido (`display: none` en `.tp-block-h`). Hallazgo corregido: `nowWord` nacía en -1 en cada re-arranque del efecto, dejando una barra huérfana al completar página; se resiembra desde el DOM.
- [x] 4.4 Subir a 2.1.15, abrir PR con el commit pendiente de release-notes, mergear y verificar que el release sale con las secciones generadas del historial. (PR #24 mergeada; release v2.1.15 con 4 artefactos y cuerpo generado del historial: «Novedades — light words whole with a karaoke sweep (#24)».)
