# Athena — reglas de la casa (para agentes y humanos)

## Qué es Athena (30 segundos)

Lector local-first de PDF/EPUB: servidor en tu PC (Vite + React + Express)
+ app Android nativa offline (Kotlin + Jetpack Compose). Sin cuentas, sin nube
y sin telemetría por defecto: el modo opcional de telemetría es opt-in, guarda
eventos anónimos de uso en el servidor propio y nunca envía libros, títulos ni
texto.
El producto es **la última página**: riel de progreso, racha y ETA honesta
que te devuelven a leer hoy.

## Comandos

- Dev: `bun run dev` (offline) / `bun run dev:lan` (lan) — API (Bun) en 3001
  + web (Vite) en 3000 que la proxya.
- Producción: `bun run build` (vite + esbuild → `dist/` + `server-dist/`)
  y `bun run start` / `start:lan` (Node sirve web + API en el 3000).
- CLI de la casa: `bun run athena init|start|doctor|backup|restore|bundle|home|migrate-home`
  (o `./scripts/athena`); gestiona ATHENA_HOME — ver `src/core/data-home.ts`.
  `backup` usa una instantánea SQLite consistente y `restore` solo escribe en
  una casa vacía.
- Standalone solo-Node: tras el build, `./scripts/athena bundle` produce
  `release/athena-standalone-<versión>.tar.gz` (sin node_modules dentro).
- Calidad: `bunx tsc --noEmit` · `bun run lint` · `bun test`.
- Android nativo: `bun run apk:test` (JVM), `bun run apk:debug` y
  `bun run apk:release` (Gradle en `android-native/`); el workflow
  «Athena Android» compila y firma el APK y lo llama «Athena Release» tras
  un dispatch manual desde `main`. Requiere JDK 21 y Android SDK 36.
- Linux: `bash scripts/package-linux.sh` (.tar.gz),
  `bash scripts/package-deb.sh` (.deb) y `bash scripts/package-appimage.sh`
  (.AppImage portable con Node dentro) — workflow «Athena Linux», llamado por
  el release manual.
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
- `vite.config.ts` — build de la SPA React de escritorio.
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
- `tests/` — tests de integración (contratos de API, marca, empaquetado nativo).
- `scripts/` — recetas de build/empaquetado (dev, build-server,
  standalone, tarball/.deb) y el CLI `scripts/athena`. Sin lógica de
  negocio aquí. `sync-pdfjs.mjs` deja los recursos de pdf.js en
  `public/pdfjs/` (gitignored: salen de node_modules).
- `android-native/` — app Android nativa (Kotlin + Compose + Gradle). La firma
  **no** vive en el repo: el keystore va en los secretos del CI
  (`ANDROID_KEYSTORE_BASE64` + `ANDROID_STORE_PASSWORD`/`ANDROID_KEY_ALIAS`/
  `ANDROID_KEY_PASSWORD`) y `android-native/keystore/` está en `.gitignore`.
  `android-native/app/build.gradle.kts` lee la versión de `package.json`
  (`appVersionName` + `appVersionCode` derivado), así que no hay versión
  hardcodeada que desincronizar; el build además valida la huella SHA-256 del
  keystore de Athena.

  **Subir la versión ANTES de mergear a `main`.** Los releases se publican a
  mano desde `main` (Actions → Athena Release → Run workflow), pero cada uno
  usa `package.json` como tag inmutable `v<versión>`. Sin bump, el workflow se
  niega a repetir el tag; además el `versionCode` quedaría igual y los móviles
  ya actualizados **no recibirían el cambio** (Android lo toma como la misma
  versión o una regresión). Regla: cambio que merezca release → sube el parche
  (`2.1.0` → `2.1.1`) en el mismo PR. `versionCode` = mayor·100000 +
  menor·1000 + parche·10, así que 201010 > 201000. El workflow construye
  primero y publica desde un borrador; si falla la subida borra borrador y tag
  para que reintentar no deje una release a medias.

  **El icono del launcher tiene cuatro piezas y hay que tocar las cuatro.**
  Este repositorio ya perdió dos rondas cambiando solo una: el fondo del icono
  pasó a tinta, el vector del libro-pórtico se dibujó… y el móvil seguía
  enseñando el icono viejo, porque `mipmap-anydpi-v26/ic_launcher.xml` apuntaba
  al PNG de la plantilla y nadie referenciaba el vector.

  | Pieza | Archivo | Quién lo usa |
  | --- | --- | --- |
  | Icono adaptativo | `mipmap-anydpi-v26/ic_launcher{,_round}.xml` | Android 8+ (casi todo móvil) |
  | Capa de color | `drawable/ic_launcher_foreground.xml` (vector) | el adaptativo |
  | Capa monocroma | `drawable/ic_launcher_monochrome.xml` | iconos con tema, Android 13+ |
  | PNG heredados | `mipmap-*/ic_launcher{,_round}.png` | Android 7 e inferiores |

  Reglas: el adaptativo apunta a `@drawable/`, **nunca** a `@mipmap/`, para el
  frente; el vector y los PNG llevan la **misma geometría** (la del libro-pórtico
  generado por `scripts/generate-brand-assets.py`; el PNG es la misma figura
  centrada en el lienzo). `tests/mobile-packaging.test.ts` vigila las
  referencias, la capa monocroma y que no queden restos de plantillas viejas.

  **Los PNG `mipmap-*/ic_launcher_foreground.png` no se vuelven a añadir.**
  Si alguien escribe `@mipmap/ic_launcher_foreground` en el icono adaptativo
  el enlace de recursos falla y se ve en el PR.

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
  `vite.config.ts`, `package.json`, `bun.lock`, `android-native/`,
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

### Marca: el pórtico del libro

- El símbolo de Athena es un **libro bajo un frontón clásico** («el pórtico del
  libro»): frontón redondeado con tímpano calado, dos páginas ligeramente
  curvadas y un marcapáginas/riel fino de terracota sobre una grilla de 108
  unidades. La píldora es papel, no bloque: curvas suaves, esquinas redondeadas
  y la cinta algo más estrecha. Nada de
  búhos ni mascotas prestadas de otras apps; el producto es el libro y la
  última página. Paleta de marca: tinta `#17130F`, mármol `#F3F0E8`, terracota
  profunda `#9B2B00` (superficies claras) y terracota viva `#DC5A3A` (superficies
  oscuras y acentos del icono). Los hexes viven en `editorial.css` como
  `--brand-*` y son la referencia para Android y los assets.
- **Fuente única de los assets**: `scripts/generate-brand-assets.py` (Pillow,
  fontTools, brotli) genera `public/brand/athena-icon.svg`,
  `public/brand/athena-wordmark.svg` (wordmark Geist 620 en trazos, sin
  `<text>`, sobre placa de tinta), `public/athena-seal.svg`,
  `packaging/linux/athena.png`, los vectores, mipmaps e icono de notificación de
  `android-native/`. Si cambia la geometría o la paleta, se edita el script,
  se ejecuta y se actualizan
  `src/components/brand/AthenaMark.tsx` y `tests/brand-papel.test.ts`.
- La UI React usa `AthenaMark` (libro-pórtico con `currentColor` para el mármol y
  `var(--primary)` para el marcapáginas). La app nativa tiene su equivalente
  Compose en `android-native/.../ui/brand/AthenaMark.kt`. El icono adaptativo
  pinta el fondo `#17130F` y la capa frontal/monocroma llevan las mismas
  cuadrículas.
- `README.md` usa `public/brand/athena-wordmark.svg` (placa de tinta: se lee
  igual en GitHub claro y oscuro). El favicon es `public/athena-seal.svg`.

### Sistema visual de escritorio: Editorial / Swiss

- La web de escritorio viste un sistema **Editorial / Swiss** propio. Sus
  tokens, tipografía y componentes viven en `src/styles/editorial.css`, que se
  importa **después** de `globals.css` y sobreescribe la paleta, `--font-display`
  (Geist para títulos; EB Garamond para acentos editoriales; Literata/Garamond/
  Atkinson siguen siendo solo fuentes de lectura) y las primitivas Radix.
- Papel de mármol cálido, tinta casi negra y acento terracota; grilla estricta,
  filetes de 1 px, cero radios y sombras suaves solo en superficies flotantes.
  La fotografía clásica vive en placas intencionales (`public/editorial/`),
  nunca como fondo fijo de toda la página.
- Clases propias para superficies nuevas: `editorial-page`, `editorial-masthead`,
  `editorial-title`, `editorial-lead`, `editorial-label`, `editorial-meta`,
  `editorial-section-head`, `editorial-photo`, `book-ledger` y `book-row`.
  Las clases históricas `.brutal*`, `.papel-*` y `.athena-capa2` quedan puenteadas
  por `editorial.css`: no agregar usos nuevos de esas clases.
- Al portar la identidad a `android-native/`, reutilizar la misma paleta y
  jerarquía; las reglas de legibilidad del lector mandan sobre la estética.

### App Android nativa

- `android-native/` es la única app Android (Kotlin + Jetpack Compose). El APK
  Capacitor y su motor offline (`android/`, `public/athena-offline.js`) fueron
  retirados; el workflow «Athena Android» compila y firma esta app.
- Mismo `applicationId` (`com.morino23.athena`) y misma versión que nacen de
  `package.json`; la variante `debug` lleva el sufijo `.debug`. La firma release
  usa los secretos del CI y la misma clave que la app anterior, de modo que el
  APK actualiza en el sitio sin perder el directorio de datos.
- Stack: Kotlin 2.2, Compose Material 3, SQLite nativo sin ORM, coroutines y
  ML Kit Text Recognition (OCR latino en el dispositivo). El esquema de
  `Book`, `ReadingSession`, `Badge` y `Vocab` espeja `src/lib/db.ts`; los
  ficheros se guardan bajo `filesDir` con rutas relativas (`books/`, `covers/`,
  `ocr/`, `teleprompter/`).
- Funciones portadas: biblioteca, lectores EPUB/PDF, vista continua EPUB,
  lector de texto OCR de PDF, teleprompter EPUB y PDF (con fondo propio, modos,
  guía, auto, sonido, tipografía y encendido letra a letra con degradado, título
  que sube/se enciende y arrastre vertical para releer), estadísticas, racha, insignias, avisos
  diarios, búsqueda de autor, sincronización con el escritorio, ajustes
  (tema, idioma es/en/pt, meta diaria, fuentes de lectura, riel, teleprompter)
  y exportación/importación mediante la Copia de la casa. Incluye actualizador
  desde GitHub (comprueba al abrir o volver a primer plano, descarga el APK
  firmado y pide confirmación al instalador; respaldo por redirección si la
  API falla) y Acerca de (versión instalada, creador, licencia, enlace).
  La Copia de la casa sincroniza biblioteca y progreso automáticamente cada
  minuto en primer plano cuando hay dirección guardada (gana el lado con
  `lastReadAt` más reciente; ajustes y vocabulario siguen en Traer/Enviar).
  La telemetría de uso es opcional (desactivada por defecto), anónima y se
  guarda en el servidor propio; nunca envía libros, títulos ni texto.
  Cada lector nativo registra sesiones diarias de lectura (páginas tras 15 s
  visibles; páginas terminadas en teleprompter) para racha, meta diaria y
  tiempo; al alcanzar la meta diaria muestra una celebración única del día.
- Reglas puras portadas (paginación EPUB, timing del teleprompter, estadísticas,
  recordatorios, OCR de texto, sync, versiones de actualización) viven en
  `android-native/app/src/main/java/com/morino23/athena/core/` con tests JVM en
  `android-native/app/src/test/java/`. Al cambiar una regla de lectura,
  actualizar el espejo nativo y el TS en el mismo PR.
- Build/test local: JDK 21 y Android SDK 36; `bun run apk:test`,
  `bun run apk:debug` y `bun run apk:release` (o `./gradlew` dentro de
  `android-native/`). El CI ejecuta los tests JVM nativos en cada PR; los
  workflows cachean Gradle y reintentan fallos transitorios de Maven Central.
- **Migración de datos:** el APK nativo no lee IndexedDB/OPFS del WebView de la
  app anterior. Antes de cambiar, sincroniza la app Capacitor con el servidor
  de escritorio; después, en la app nativa, usa la Copia de la casa → Traer
  (la biblioteca vacía muestra un acceso directo). El APK de release conserva
  `applicationId` y firma para instalarse encima de la app anterior.
- Modos de lectura avanzados de escritorio (X-Ray, notas con candado, lectura
  dual, etc.) siguen solo en la web; la app nativa cubre el lector, el
  teleprompter, la racha y la copia de la casa.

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
     y con las palabras que contienen a otras («diálogo» contiene «logo»).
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
  La app nativa consume las rutas de la Copia de la casa en `server/api.ts`
  (sync). Si cambias una de esas rutas, actualiza `ServerSync.kt` y sus tests
  en el mismo PR.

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
repo: una persona + agentes, release manual e inmutable desde `main`).

- Todo cambio entra en un PR pequeño a `main`, con su salto de parche en el
  mismo PR (lo vigila el paso «Version bump» de CI). Si no cabe en un cambio
  lógico, se parte en varios PRs. Nada de ramas largas ni releases acumuladas.
- Cambios rutinarios (dependencias, tooling, docs): van directos; la puerta
  verde de CI (tsc + lint + tests) es su única validación.
- Cambios en **lectura/teleprompter, esquema de BD, contrato API de la copia o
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
5. ¿Tocaste una ruta de `server/api.ts` usada por la copia? → actualiza
   `android-native/.../data/ServerSync.kt` y sus tests (mismo contrato, mismo PR).
6. ¿Tocaste UI de lectura? → prueba de humo en el APK (o emulador), no solo
   en el navegador del escritorio.
7. ¿Tocaste el empaquetado? → `bun run apk:test`/`apk:release` o
   `bash scripts/package-linux.sh` según el destino.

## Prohibido

- Commitear secretos: `.env*`, tokens, `*.pem`.
- Commitear estado: `*.db`, `db/*`, `public/uploads/*`, `public/pdfjs/`
  (se sincroniza desde node_modules), logs, snapshots.
- Introducir dependencias sin justificarlo en la descripción del PR.
- Cambiar el contrato `{ ok, data?, error? }` en un solo lado.
- Volver a meter un ORM o un paso técnico de BD: la BD nace sola.
