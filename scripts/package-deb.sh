#!/usr/bin/env bash
# Athena · paquete .deb para Debian/Ubuntu (ver README.md)
#
# Monta la jerarquía de un paquete Debian a partir del build de producción
# (server-dist/ + dist/) ya hecho y lo compila con dpkg-deb. Lo llama
# .github/workflows/release-linux.yml justo después de `bun run build`.
#
#   /usr/share/athena               la app (standalone + Node privado)
#   /opt/athena                     symlink a /usr/share/athena (compat)
#   /usr/bin/athena                 el CLI de la casa (symlink a la app)
#   /usr/share/doc/athena/       copyright (MIT) + INICIO-RAPIDO.txt
#   /usr/share/applications/io.github.morino23.athena.desktop
#   /usr/share/metainfo/io.github.morino23.athena.appdata.xml
#   /usr/share/icons/hicolor/256x256/apps/io.github.morino23.athena.png
#   DEBIAN/{control,postinst,postrm}
#
# La jerarquía compartida con el AppImage la monta scripts/linux-install-tree.sh:
# antes este script solo copiaba la app a /opt y el paquete salía SIN icono ni
# metadatos AppStream, así que no aparecía con cara en ningún menú.
#
# Los datos de la persona NUNCA van en el paquete: viven en la casa de datos
# (~/.local/share/athena o ATHENA_HOME) y sobreviven al paquete. El runtime
# no necesita node_modules: el build va self-contained y la BD usa el SQLite
# integrado en Node (≥ 23.4).
set -euo pipefail

VERSION=$(node -e "console.log(require('./package.json').version)")
DEBROOT="release/deb-root"
APP="$DEBROOT/usr/share/athena"
DOC="$DEBROOT/usr/share/doc/athena"
DEB="release/athena_${VERSION}_amd64.deb"

[ -f server-dist/server.cjs ] || { echo "Falta el build de producción (server-dist). Ejecuta antes: bun run build"; exit 1; }
command -v dpkg-deb >/dev/null 2>&1 || { echo "Falta dpkg-deb (viene con dpkg en Debian/Ubuntu)."; exit 1; }

rm -rf "$DEBROOT"
mkdir -p "$DEBROOT/DEBIAN" "$DOC"

# 1) La app la monta el instalador común en usr/share/athena (standalone +
#    Node privado en $APP/node). NO se archiva el repo entero en /opt: eso
#    duplicaba la app (17 MB muertos) y el symlink de abajo nunca se creaba
#    como tal porque el directorio ya existía.
# 2) Escritorio, icono y metadatos: la misma jerarquía que el AppImage
bash scripts/linux-install-tree.sh "$DEBROOT"
#    /opt/athena es SOLO un symlink a la app real (compat con el paquete
#    anterior, que la instalaba ahí).
mkdir -p "$DEBROOT/opt"
ln -s /usr/share/athena "$DEBROOT/opt/athena"

# 3) Documentación
cat > "$DOC/INICIO-RAPIDO.txt" <<EOF
Athena ${VERSION} — inicio rápido
Manual completo: https://github.com/MoriNo23/Athena

REQUISITO: ninguno en el sistema. El paquete trae su Node privado
(≥ 23.4) en /usr/share/athena/node y el servidor ya va compilado:
no instala dependencias, ejecuta y a leer.

ARRANQUE:
  athena start       # → http://localhost:3000   (en tu red: athena start --lan)
  (equivalente: node /usr/share/athena/server-dist/server.cjs)

La BD se crea sola en el primer arranque (~/.local/share/athena).
Tus datos viven FUERA del paquete (o \$ATHENA_HOME): sobreviven a
actualizaciones y a desinstalar. Log: <casa>/server.log
Diagnóstico: athena doctor  ·  Copia de seguridad: athena backup
EOF
cat > "$DOC/copyright" <<EOF
Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: Athena
Source: https://github.com/MoriNo23/Athena

Files: *
Copyright: 2026 MoriNo23
License: MIT
Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:
.
The above copyright notice and this permission notice shall be included
in all copies or substantial portions of the Software.
.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
EOF

# 4) Metadatos y guiones del paquete
INSTALLED_SIZE=$(du -sk "$APP" | cut -f1)
cat > "$DEBROOT/DEBIAN/control" <<EOF
Package: athena
Version: ${VERSION}
Section: web
Priority: optional
Architecture: amd64
Installed-Size: ${INSTALLED_SIZE}
Maintainer: MoriNo23 <MoriNo23@users.noreply.github.com>
Homepage: https://github.com/MoriNo23/Athena
Description: Lector local-first de PDF y EPUB — la última página
 Athena es una app de lectura para tu propio PC: riel de progreso,
 racha de lectura, insignias por libros terminados, lectura dual con
 PDF compañero, OCR, diccionario y modo teleprompter. Todo corre en tu
 máquina: sin nube, sin cuentas y sin telemetría.
 .
 Instala la app en /usr/share/athena (con enlace /opt/athena) con el
 comando «athena» (start, doctor, backup). Tu biblioteca vive en
 ~/.local/share/athena y sobrevive a actualizaciones y a desinstalar
 el paquete.
 .
 Trae un Node ≥ 23.4 privado en /usr/share/athena/node (nunca pisa el
 /usr/bin/node del sistema); va todo precompilado y sin dependencias.
EOF

cat > "$DEBROOT/DEBIAN/postinst" <<'EOF'
#!/bin/sh
# Nada que instalar: el build va self-contained con su Node privado
# (/usr/share/athena/node) y la BD nace sola. Jamás se tocan los datos.
set -e
echo "Athena instalada en /usr/share/athena (comando: athena)."
echo "  A diario:     athena start     # http://localhost:3000"
echo "  En tu red:    athena start --lan"
echo "Tus datos viven en ~/.local/share/athena (o \$ATHENA_HOME):"
echo "sobreviven a actualizaciones y a desinstalar el paquete."
exit 0
EOF

cat > "$DEBROOT/DEBIAN/postrm" <<'EOF'
#!/bin/sh
# Limpia SOLO los ficheros generados por el paquete. Los datos de la
# persona (ATHENA_HOME o ~/.local/share/athena) no se tocan jamás.
set -e
rm -f /opt/athena
rm -rf /usr/share/athena
echo "Athena desinstalada. Tus datos siguen en tu casa de datos."
exit 0
EOF
chmod 755 "$DEBROOT/DEBIAN/postinst" "$DEBROOT/DEBIAN/postrm"
sh -n "$DEBROOT/DEBIAN/postinst"   # syntax check
sh -n "$DEBROOT/DEBIAN/postrm"     # syntax check

# 5) Compilar el .deb
dpkg-deb --build --root-owner-group "$DEBROOT" "$DEB" >/dev/null
echo "Paquete listo: $DEB ($(du -h "$DEB" | cut -f1))"
dpkg-deb --info "$DEB" | sed -n '1,12p'
