# Design

## Intent

Que el ojo siga **palabras** al ritmo del habla, no letras. Para leer en voz alta y aprender léxico, la palabra es la unidad; el barrido hace visible qué palabra se está diciendo y cuánto le queda.

## Goals

- Pintado por palabra con el mismo timeline de siempre: pausas de puntuación y piso de títulos intactos.
- El barrido de la palabra activa dura lo que el motor le da (suma de sus caracteres), así se detiene en comas y puntos en vez de correr a velocidad constante.
- Rebobinar apaga al instante; el barrido nunca corre al revés.
- Móvil/APK sin repintado por cuadro: el barrido es un `transform: scaleX` sobre un pseudo-elemento, sin `background-clip: text`, sin `filter` y sin `backdrop-filter` (las tres causas del parpadeo documentadas en `globals.css`).
- La calibración de contraste del texto pendiente se conserva (0,55; 0,68 en pantallas estrechas): lo ya leído no se atenúa por debajo de lo auditado.

## Non-goals

- Barrido continuo de línea completa a velocidad constante: se desincroniza con la puntuación y contradice «se emiten sonidos».
- Atenuar lo ya leído al estilo Spotify: la auditoría fijó el contraste del texto atenuado para que siga siendo legible; volver a leer hacia atrás es parte de estudiar. Si se quiere, será un ajuste aparte con piso de contraste.
- Cambiar el motor de tiempos, el scroll, el paginado o los títulos.
- Nuevos ajustes: sin opción extra, la palabra es la unidad por defecto.

## Approaches

- **A — palabra a palabra sin barrido.** Mínimo cambio de pintado; pero la dueña pidió el efecto karaoke: ver cuánto queda dentro de la palabra.
- **B — palabra + barrido por palabra (elegida).** El barrido se anima por CSS con la duración publicada por el motor; un `scaleX` por palabra, sincronizado con la puntuación.
- **C — línea completa con degradado a velocidad constante.** Descartada: se adelanta en las comas y se atrasa en los puntos; además obliga a animar una máscara grande por cuadro.

## Design

- `src/core/teleprompter.ts`: helper puro `teleprompterWordRanges(text)` → `{ start, end }[]` (índices de carácter, espacios incluidos al final de la palabra) y `teleprompterWordIndex(steps, wordRanges)` → para qué palabra se enciende cada paso. Sin tocar `buildTeleprompterStream`.
- `TeleprompterOverlay`: renderiza `words.map(w => <span className="tp-w">{chars.map(<span className="tp-ch">)}</span>)`, partiendo con la misma segmentación que el core para que los índices coincidan exactamente.
- `use-teleprompter-player`: en cada paso enciende la palabra entera cuyo rango contiene el carácter (los `.tp-ch` ya leídos conservan `.on`, como hoy); la activa recibe `.now` y `--tp-word-ms` antes de la clase, así la animación arranca con la duración correcta. El índice palabra↔carácter se reconstruye del DOM (`.tp-w`), no del stream: los spans y los pasos van alineados.
- `globals.css`: las letras leídas siguen con `.on` (sin transición: la palabra se enciende de golpe); `.tp-w.now` lleva un `::before` que escala de 0 a 1 en `--tp-word-ms` (subrayado fino bajo la palabra). `.tp-paused` congela el barrido con el motor. `prefers-reduced-motion` y el modo instantáneo lo apagan.
- Los encabezados mantienen su coreografía de bloque: en un `.tp-block-h` no hay barrido por palabra.
- Test: rangos de palabra (puntuación, comillas, espacios), índice de palabra por paso y que la duración de la palabra sume las unidades de sus caracteres.
- Verificación: escritorio (Brave) y APK midiendo que la palabra se enciende completa y que el barrido dura el tiempo esperado; captura y consola.

## Decisions already taken

- Enfoque B, elegido por la dueña: palabra + barrido.
- Sin atenuar retroactivamente lo leído (contraste auditado).
- Sin ajuste nuevo: la palabra es la unidad.

## Left to the builder

- Geometría exacta del barrido (subrayado fino vs. banda translúcida) con la misma lógica de tiempo.
- Si el barrido necesita un matiz propio del tema oscuro.
- Medición de jank en el WebView del AVD.
