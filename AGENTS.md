# Athena — reglas de la casa (para agentes y humanos)

## Qué es Athena (30 segundos)

Lector local-first de PDF/EPUB: servidor en tu PC (Vite + React + Express)
+ APK Android offline (Capacitor). Sin cuentas, sin nube, sin telemetría.
El producto es **la última página**: riel de progreso, racha y ETA honesta
que te devuelven a leer hoy.

## Comandos

- Dev: `bun run dev` (offline) / `bun run dev:lan` (lan) — API (Bun) en 3001
  + web (Vite) en 3000 que la proxya.
- Producción: `bun run build` (vite + esbuild → `dist/` + `server-dist/`)
  y `bun run start` / `start:lan` (Node sirve web + API en el 3000).
- CLI de la casa: `bun run athena init|start|doctor|backup|bundle|home|migrate-home`
  (o `./scripts/athena`); gestiona ATHENA_HOME — ver `src/core/data-home.ts`.
- Standalone solo-Node: tras el build, `./scripts/athena bundle` produce
  `release/athena-standalone-<versión>.tar.gz` (sin node_modules dentro).
- Calidad: `bunx tsc --noEmit` · `bun run lint` · `bun test`.
- APK: `bun run apk:sync` y luego `android/gradlew assembleRelease`
  (o dejar que lo compile GitHub Actions: workflow «Athena Android», tags v*).
- Linux: `bash scripts/package-linux.sh` (.tar.gz),
  `bash scripts/package-deb.sh` (.deb) y `bash scripts/package-appimage.sh`
  (.AppImage portable con Node dentro) — workflow «Athena Linux» (tags v*).
  `package-appimage.sh` va SIEMPRE el último: `package-linux.sh` limpia
  `release/` al empezar.

## Idioma

- Código, comentarios, tests, commits, PRs, issues y CI: **inglés**.
- `README.md`: inglés (puerta pública del repo).
- Documentación de la casa (este archivo): **español**. Los términos propios
  (*riel*, *insignias*, «la última página») nacen en español y se traducen
  después, nunca al revés.

## Estructura de directorios

- `index.html` / `login.html` — entradas de Vite (app y puerta del candado).
- `vite.config.ts` — SPA React; en `--mode apk` compila sin login para el APK.
- `server/` — el servidor Express: `index.ts` (candado, estáticos, arranque)
  y `api.ts` (todas las rutas `/api/**`). Handlers finos: validan y delegan.
- `src/core/` — el núcleo único: reglas y contratos de la casa (tipos del
  dominio, riel/racha/ETA, candado, casa de datos, contrato `db/config.json`,
  papelera con deshacer, motores EPUB y PDF-texto, timing del teleprompter,
  gestos del dedo). Sin Express, React, SQLite, PDF.js ni zustand: eso es
  pegamento. Sus tests viven al lado: `foo.ts` + `foo.test.ts`.
- `src/lib/` — pegamento con terceros y estado de UI: SQLite (`db.ts`, la
  capa de datos sin ORM), PDF.js (`pdf-client.ts`), Tesseract (`ocr.ts`),
  cámara (`camera.ts`), i18n, store de ajustes (zustand), CORS de la copia
  (`cors.ts`).
- `src/components/`, `src/hooks/` — UI reutilizable (shadcn/ui + Tailwind).
- `public/athena-offline.js` — **motor offline del APK**. Espeja los
  contratos de `server/api.ts` sobre IndexedDB/OPFS. No tocar sin actualizar
  `tests/offline-engine.test.ts` en el mismo PR. Lleva además el módulo
  `sync` de la copia de la casa (Enmienda 1): sus reglas de fusión viven
  espejadas en `src/core/sync.ts`.
- `tests/` — tests de integración (motor offline, contratos de API).
- `scripts/` — recetas de build/empaquetado (dev, build-server, apk,
  standalone, tarball/.deb) y el CLI `scripts/athena`. Sin lógica de
  negocio aquí. `sync-pdfjs.mjs` deja los recursos de pdf.js en
  `public/pdfjs/` (gitignored: salen de node_modules).
- `android/` — proyecto Capacitor/Gradle del APK. La firma **no** vive en el
  repo: el keystore va en los secretos del CI (`ANDROID_KEYSTORE_BASE64` +
  `ANDROID_STORE_PASSWORD`/`ANDROID_KEY_ALIAS`/`ANDROID_KEY_PASSWORD`) y
  `android/keystore/` está en `.gitignore`. `android/app/build.gradle` lee la
  versión de `package.json` (`versionName` + `versionCode` derivado), así que
  no hay versión hardcodeada que desincronizar.

  **Subir la versión ANTES de mergear a `main`.** Cada push a `main` publica
  un release y mueve el tag `v<versión>`: si la versión no cambia, el release
  `v2.1.0` se reescribe con otra APK y el `versionCode` queda igual, así que
  los móviles que ya la tienen instalada **no la reciben como actualización**
  (Android considera que es la misma versión, o una regresión). Regla: cambio
  que merezca release → sube el parche (`2.1.0` → `2.1.1`) en el mismo PR.
  `versionCode` = mayor·100000 + menor·1000 + parche·10, así que 201010 > 201000.

  **El icono del launcher tiene cuatro piezas y hay que tocar las cuatro.**
  Este repositorio ya perdió dos rondas cambiando solo una: el fondo del icono
  pasó a sepia, el vector del pórtico se dibujó… y el móvil seguía enseñando
  la X azul de Capacitor, porque `mipmap-anydpi-v26/ic_launcher.xml` apuntaba
  al PNG de la plantilla y nadie referenciaba el vector.

  | Pieza | Archivo | Quién lo usa |
  | --- | --- | --- |
  | Icono adaptativo | `mipmap-anydpi-v26/ic_launcher{,_round}.xml` | Android 8+ (casi todo móvil) |
  | Capa de color | `drawable/ic_launcher_foreground.xml` (vector) | el adaptativo |
  | Capa monocroma | `drawable/ic_launcher_monochrome.xml` | iconos con tema, Android 13+ |
  | PNG heredados | `mipmap-*/ic_launcher{,_round}.png` | Android 7 e inferiores |

  Reglas: el adaptativo apunta a `@drawable/`, **nunca** a `@mipmap/`, para el
  frente; el vector y los PNG llevan la **misma geometría** (vector: escala
  0,36 sobre el arte de 200×126 → 72 dp de ancho, que es la zona segura;
  PNG: arte a `72·densidad` px, centrado en el lienzo de 108 dp); el splash
  es `drawable*/splash.png` **y** `values-v31/styles.xml` (Android 12+ ya no
  usa el PNG). `tests/mobile-packaging.test.ts` vigila las referencias, la
  capa monocroma y que no queden restos de la plantilla de Capacitor.

  **Los PNG `mipmap-*/ic_launcher_foreground.png` no se vuelven a añadir.**
  Fuera del proyecto, si alguien escribe `@mipmap/ic_launcher_foreground` en
  el icono adaptativo el enlace de recursos falla y se ve en el PR. Con los
  PNG presentes, compila tan tranquilo y el móvil vuelve a la X de Capacitor.

  **No se comprueba el icono abriendo el APK en el CI.** Se intentó y el paso
  mentía: AGP renombra y acorta las rutas de los recursos en release, así que
  buscar archivos por su nombre en el árbol de fuentes da falsos «falta», y
  leer la tabla de recursos depende del SDK del runner. La garantía es el
  enlazador, más los tests del árbol de fuentes. Para mirar dentro de un APK
  concreto: `unzip -l Athena-v*.apk | grep ic_launcher`.
- `db/` y `public/uploads/` — estado real de la biblioteca en modo legacy
  (dentro del repo). Jamás se commitean. Con `ATHENA_HOME` (default
  `~/.local/share/athena`) los datos viven FUERA del repo.

### El paquete Linux se instala desde un solo sitio

`scripts/linux-install-tree.sh <destino> [--atajos-appimage]` es el único que
sabe cómo se instala Athena en Linux: `usr/share/athena` (app), `usr/bin/athena`
(symlink al CLI), `.desktop`, icono `hicolor/256x256` y metainfo AppStream.
`package-deb.sh` y `package-appimage.sh` lo llaman; **nunca montan su propia
jerarquía**. Dos jerarquías paralelas fueron justo el fallo: el AppImage tenía
icono y el `.deb` no, así que la app no aparecía con cara en ningún menú.

- `--atajos-appimage` añade `.DirIcon` y el `.desktop` a la raíz del AppDir,
  que es donde la especificación de AppDir los exige. En un `.deb` esos dos
  archivos sueltos en la raíz sobran y confunden al gestor.
- **`.DirIcon` tiene que ser un PNG**, copia y no symlink al SVG. appimagetool
  ya rechaza el SVG («hard to parse») y su aviso dice que la próxima versión
  negará a construir el AppImage. Antes esto era un warning con el job en
  verde, o sea un release que se caería solo sin tocar el código.
- El CLI **no** está en `standalone/`; se copia de `scripts/athena`. Sin él el
  symlink de `usr/bin/athena` queda roto y el paquete no tiene `athena start`.
- **Autostart al entrar en el equipo**: `athena autostart on|off|status` deja
  un `.desktop` XDG en `~/.config/autostart/` (sin systemd: lo lee cualquier
  escritorio y quitarlo es borrar un archivo). `athena init` lo activa por
  defecto (`ATHENA_NO_AUTOSTART=1` lo salta). Dentro del AppImage el `Exec`
  apunta a `$APPIMAGE`, nunca al montaje efímero. Al arrancar, el servidor
  dispara `notify-send` best-effort (`ATHENA_NOTIFICAR=0` lo apaga) y el
  navegador puede avisar con la Notification API (`src/lib/browser-notify.ts`,
  permiso a cargo del botón de Ajustes). **Icono de bandeja: sí, best-effort** (`server/tray.ts`, con `dbus-next`
justificado en su PR): item StatusNotifierItem + menú DBusMenu (Abrir /
Salir) que el servidor registra en el watcher que haya (KDE/KWin primero,
Ayatana después). En Plasma se ve junto al reloj; GNOME sin extensión lo
oculta y no pasa nada. Sin bus o sin watcher el servidor arranca igual;
`ATHENA_TRAY=0` lo apaga. El icono sale del tema (`athena`, el que instalan
los paquetes Linux); `usocket` quedó external en el bundle a propósito
(sin su addon nativo, dbus-next cae a `net` en buses por path).
- **El Node del `.deb` es privado** (`/usr/share/athena/node`, lo prefiere el
  CLI con `node_de_athena`): jamás a `/usr/bin/node`, que pertenece al paquete
  `nodejs` del sistema y pisarlo rompe `dpkg`. En el AppImage sí va a
  `usr/bin/node` porque la imagen es un espacio privado. Y el AppRun de
  prueba del smoke **nunca** es el del paquete publicado: humo a `/tmp`,
  build real después, y arranque verificado contra el puerto en CI.
- Metadatos AppStream en `packaging/linux/athena.metainfo.xml`, validados con
  `appstreamcli validate --no-net` como paso propio del CI. El archivo se llama
  como su `<id>` (lo exige la especificación), `<metadata_license>` es SPDX y
  de la lista permitida, y el texto de `<description>` va en `<p>`.

### El resumen del run se lee: cero avisos de relleno

Lo que aparece arriba del log de un run son las **anotaciones**. Si ahí hay
avisos que no son un problema, la persona aprende a ignorar el bloque… y con
él, el aviso que sí importaba (así se colaron durante semanas el `.DirIcon`
inválido y el AppStream que faltaban, con el job en verde).

- **Runners con versión fija**: `ubuntu-24.04`, nunca `ubuntu-latest`. La
  etiqueta se mueve sola —está migrando a Ubuntu 26.04, termina el
  19-nov-2026— y cada job emitía su aviso en el resumen. Subir a 26.04 es una
  decisión aparte, probada, no un cambio de martes.
- **Nada de `::notice::` para decir «todo bien»**: el verde del job ya lo dice,
  y cada notice es otra entrada que hay que leer y descartar. Las anotaciones
  son para lo que hay que mirar: `::error::` con el motivo, `::warning::` con
  lo que conviene saber.
- Cuando un paso falla, **cada línea del error va como anotación**: GitHub solo
  muestra la primera del mensaje, y un error de una línea no se diagnostica.

### La raíz se queda limpia (regla anti-caos)

El repositorio se percibe por su raíz: si la raíz parece un cajón, el repo
parece caótico, aunque el código dentro esté ordenado.

- En la raíz SOLO vive configuración del proyecto y puntos de entrada:
  `README.md`, `AGENTS.md`, `LICENSE`, `.gitignore`, `.editorconfig`,
  `.gitattributes`, `components.json`, `eslint.config.mjs`, `tsconfig.json`,
  `vite.config.ts`, `capacitor.config.ts`, `package.json`, `bun.lock`,
  `index.html`, `login.html`. Nada más sin justificarlo en el PR.
- Un archivo nuevo nunca cae «por ahora» en la raíz ni «por ahora» suelto
  donde toque: auxiliar de UI → `src/lib/` o `src/hooks/`; regla de negocio
  → `src/core/`; receta de build → `scripts/`; doc de casa → `AGENTS.md`
  (sección existente o nueva, no un archivo nuevo).
- El que desordena, recoge: el PR que introduce un archivo también decide
  su casa definitiva. «Luego lo muevo» no es una respuesta.
- Los archivos de configuración viejos NO se heredan por inercia: si algo
  referencia rutas que ya no existen (`src/app/`, `.next/`, `prisma/`), se
  corrige o se borra en el PR que lo descubre, no se deja «porque no molesta».

### Revisión de archivos viejos (auditoría de estancamiento)

Lo que nadie toca se pudre en silencio: un workflow con un trigger roto no
falla ruidosamente, simplemente NUNCA SE DISPARA y nadie lo nota. Por eso
la casa revisa lo viejo de forma explícita:

- Cada PR grande (o al menos una vez al mes) pasa por esta lista:
  1. **Estancados**: `git ls-files` + `git log -1 --format=%as` por archivo.
     Todo lo que lleve 3+ semanas sin tocarse se mira con ojo fresco:
     ¿sigue correcto, sigue aportando, o es peso muerto de una era pasada?
  2. **Huérfanos**: archivo que nadie importa y nadie referencia (grep de su
     nombre en `src/`, `server/`, `public/`, `scripts/`, `tests/` y los
     html). Sin referencias reales → se borra. Ojo con los falsos positivos
     (el motor offline y los tests se referencian por convención, no por
     import) y con las palabras que contienen a otras («diálogo» contiene
     «logo»).
  3. **Config podrida en silencio**: los workflows y configs no casan con el
     stack real (`components.json` apuntando a `src/app/globals.css` cuando
     los estilos viven en `src/styles/`), ignores de directorios borrados,
     dependencias que ya no se importan. Se corrige en el mismo PR.
  4. **Leftovers de eras anteriores**: Next.js, Vercel, Docker, Prisma,
     OpenCode, python de verificación… si la era murió, sus restos también.
- Criterio de decisión para cada archivo viejo: **correcto y aporta → se
  queda; correcto pero pesa → se simplifica; incorrecto u huérfano → se
  borra**. Dudar es eliminar: el historial de git lo guarda todo.
- Lo descubierto en la auditoría se arregla EN el PR de la auditoría, con
  su entrada en la descripción. Las auditorías que «encuentran» pero no
  corrigen son teatro.

## Convenciones técnicas

- TypeScript strict, Bun como runtime de dev/tests, Node en producción.
- Tailwind para estilos; **sin objetos de estilo inline** (excepciones
  documentadas en el código).
- La BD es SQLite del propio runtime (node:sqlite en Node ≥ 23.4,
  bun:sqlite en Bun) — `src/lib/db.ts` la abre y crea el esquema solo.
  El esquema vive ahí embebido y respeta el formato en disco que dejaba
  Prisma (fechas como ms INTEGER, JSON como TEXT): una biblioteca vieja
  sigue funcionando tal cual. Cambios de esquema = tocar `ESQUEMA` en
  `db.ts` + su test, con cuidado de no romper bibliotecas existentes.
- Toda respuesta API sigue `{ ok: boolean, data?: T, error?: string }`.
  El motor offline replica ESTE contrato: si cambias una ruta API, cambias
  su espejo en `public/athena-offline.js` y sus tests en el mismo PR.

## Commits

- Conventional Commits en inglés: `feat:`, `fix:`, `refactor:`, `docs:`,
  `chore:`, `ci:`, `test:`.
- Primera línea de ≤ 72 caracteres, en imperativo («add», no «added»).
- Un commit = un cambio lógico coherente. Sin firmas automáticas.
- **El asunto es texto público**: el release se arma de los asuntos entre
  tags con `scripts/release-notes.mjs` (Novedades, Correcciones, Mejoras,
  Mantenimiento). `docs`/`test`/`ci`/`build`/`style` no se publican; un tipo
  desconocido cae en «Otros». Se escribe pensando en quien lo lee, sin
  prefijo interno ni jerga de rama.

## Método de trabajo

**Incremental con espiral de medición en lo arriesgado** (pensado para este
repo: una persona + agentes, release automática en cada push a `main`).

- Todo cambio entra en un PR pequeño a `main`, con su salto de parche en el
  mismo PR (lo vigila el paso «Version bump» de CI). Si no cabe en un cambio
  lógico, se parte en varios PRs. Nada de ramas largas ni releases acumuladas.
- Cambios rutinarios (dependencias, tooling, docs): van directos; la puerta
  verde de CI (tsc + lint + tests) es su única validación.
- Cambios en **lectura/teleprompter, esquema de BD, contrato API/offline o
  empaquetado** hacen la vuelta de espiral: diseño corto (OpenSpec) → spike
  visual desechable si hay pantalla de por medio → medir en escritorio →
  medir en APK → corregir → release → **periodo de prueba en uso real antes
  de promover el delta a spec durable** (archivar con `--skip-specs`).
- La evidencia va en el PR (números, captura antes/después), no en adjetivos.
  «Funciona» sin medición no cierra un cambio de lectura.
- No Scrum, cascada, RUP ni espiral formal: presuponen equipo o presupuesto
  de análisis que aquí no existe. La ceremonia se paga solo donde hay riesgo.

## Antes de dar una tarea por terminada

1. `bunx tsc --noEmit` pasa.
2. `bun run lint` pasa.
3. `bun test` pasa.
4. ¿Tocaste el esquema de `src/lib/db.ts`? → sus tests (formato en disco
   incluido) actualizados en el mismo PR.
5. ¿Tocaste una ruta de `server/api.ts`? → actualiza su espejo en
   `public/athena-offline.js` y `tests/offline-engine.test.ts`
   (mismo contrato, mismo PR).
6. ¿Tocaste UI de lectura? → prueba de humo en el APK (o emulador), no solo
   en el navegador del escritorio.
7. ¿Tocaste el empaquetado? → `bun run apk:sync` o
   `bash scripts/package-linux.sh` según el destino.

## Prohibido

- Commitear secretos: `.env*`, tokens, `*.pem`.
- Commitear estado: `*.db`, `db/*`, `public/uploads/*`, `public/pdfjs/`
  (se sincroniza desde node_modules), logs, snapshots.
- Introducir dependencias sin justificarlo en la descripción del PR.
- Cambiar el contrato `{ ok, data?, error? }` en un solo lado.
- Volver a meter un ORM o un paso técnico de BD: la BD nace sola.
