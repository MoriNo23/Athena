# Proposal

## Why

El teleprompter revela el texto **letra a letra**: cada carácter paga su tiempo y enciende su propio span. A velocidad lenta se ve la palabra escribiéndose y a velocidad alta las transiciones de 130 ms se pisan, así que el ritmo se siente incómodo y no acompaña al habla. Nadie habla letra por letra: se emiten palabras.

Para leer en voz alta y aprender gramática y léxico, la unidad que debe encenderse es la palabra, dentro de una línea que se mantiene estable, con un barrido que marque el avance exacto.

## What Changes

- El flujo se pinta **por palabra**, no por carácter. El timeline por carácter no cambia: las pausas de coma, punto y párrafo siguen intactas; solo cambia la unidad de encendido.
- Cada palabra se estructura como `.tp-w` envolviendo sus `.tp-ch`, conservando los índices de carácter (medición, scroll y paginado no se tocan).
- La palabra activa se enciende con un **barrido** que dura exactamente lo que el motor le asigna (suma de sus caracteres, con las pausas ya incluidas), así el subrayado/highlight va al ritmo del habla y se detiene en las comas y puntos.
- Rebobinar sigue siendo instantáneo: el barrido solo existe en el estado activo.
- La calibración de contraste del texto pendiente (0,55 / 0,68 en móvil) se mantiene: no se atenúa lo ya leído más allá de lo que la auditoría dejó pasar.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `teleprompter`: el avance del texto pasa de carácter a palabra, con barrido ligado al tempo.

## Impact

- `src/core/teleprompter.ts` (rango de palabras dentro de los pasos), `src/hooks/use-teleprompter-player.ts` (pintado y barrido), `src/components/reader/TeleprompterOverlay.tsx` (spans de palabra), `src/styles/globals.css`.
- Tests en `src/core/teleprompter.test.ts` y humo en escritorio y APK.
- Entra con el salto a 2.1.15 y el commit pendiente de release-notes.
