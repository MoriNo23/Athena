# Design

## Intent

Dar a quien lee en voz alta una guía que no hay que perseguir: los ojos descansan en una altura fija y el texto fluye hacia ellos, en vez de un subrayado que barre palabra a palabra.

## Goals

- Modo `foco` seleccionable junto al `karaoke` actual (que sigue por defecto).
- En foco: sin barrido de palabra; marcas laterales en la banda focal del 40 % (la misma que usa la cámara); las marcas se van con la inmersión.
- La cámara no cambia: ya es un lerp rAF continuo con retarget sin saltos (`teleprompter-camara-estable`). El modo foco es guía visual sobre esa cámara, no un motor nuevo.
- Persistencia espejada en los tres sitios de siempre (store v18, config-file, motor offline) con tests.
- `prefers-reduced-motion`: sin sweep ya de serie; las marcas son estáticas.

## Non-goals

- RSVP/Spritz (una palabra en punto fijo): la evidencia muestra peor comprensión y fatiga al eliminar preview y regresiones; contradice aprender gramática leyendo.
- Scroll continuo cronometrado independiente del motor: la cámara ya sigue al motor con lerp; duplicar relojes es deriva segura.
- Atenuar lo ya leído ni cambiar contraste, títulos o timeline.

## Approaches

- **A — Ajuste `guideStyle` con supresión CSS del barrido + marcas** (elegida). Espeja el patrón de `headingStyle`: dos valores, un atributo de datos en el overlay, CSS por atributo. Cero cambios en el motor.
- **B — Solo marcas, sin ajuste**: se imponen. Rechazada: quien disfruta el karaoke perdería el barrido sin pedirlo.
- **C — Scroll continuo tipo teleprompter de TV como tercer modo**: redundante con la cámara lerp existente; el «continuo» percibido ya lo da el lerp con retarget por palabra.

## Design

- `TeleprompterSettings.guideStyle: "karaoke" | "foco"` (default `karaoke`), junto a `headingStyle`.
- Store: default + saneado en `teleprompterMigrado` (desconocido → `karaoke`) y versión de persistencia 17 → 18.
- Config-file: default y saneado idénticos a `headingStyle`.
- Motor offline: default `guideStyle: "karaoke"` en sus ajustes por defecto.
- Overlay: `data-guide={guideStyle}` en la raíz (junto a `data-heading-style`); en `foco`, dos spans `aria-hidden` `.tp-focus-marker` (izquierda/derecha) dentro del escenario.
- CSS: `[data-guide="foco"] .tp-w.now::before { display: none }` (mismo patrón que `.tp-block-h`); marcas absolutas a `top: 40%` con `pointer-events: none`, visibles solo en foco, y se desvanecen con `.tp-immersed` como el resto de la chrome.
- Sheet: radiogrupo «Guía de lectura» tras el de títulos, mismos botones/testids (`tp-sheet-guide-karaoke|foco`).
- i18n: claves `tp.sheet.guideStyle`, `tp.sheet.guideStyleHint`, `tp.sheet.guideKaraoke`, `tp.sheet.guideFoco` en es/en/pt.
- Tests: migración v17→v18 en `settings.test.ts` (sin campo → karaoke; `foco` sobrevive; inventado → karaoke) y casos en `config-file.test.ts`.

## Decisions already taken

- Enfoque A: ajuste espejo de `headingStyle`, sin tocar motor ni cámara.
- Karaoke sigue siendo el defecto; foco es opt-in.

## Left to the builder

- Geometría exacta de las marcas (chevrones sobrios) alineada a la banda del 40 %.
- Si en foco conviene bajar la opacidad del texto pendiente: no, se conserva la calibración auditada.
