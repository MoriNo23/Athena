package com.morino23.athena.data

import com.morino23.athena.core.BlockKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class EpubParserTest {
    private fun minimalEpub(): File {
        val file = File.createTempFile("athena-test", ".epub")
        ZipOutputStream(file.outputStream()).use { zip ->
            fun entry(name: String, text: String) {
                zip.putNextEntry(ZipEntry(name))
                zip.write(text.toByteArray(Charsets.UTF_8))
                zip.closeEntry()
            }
            entry("mimetype", "application/epub+zip")
            entry(
                "META-INF/container.xml",
                """<?xml version="1.0"?>
                <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                  <rootfiles>
                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                  </rootfiles>
                </container>""",
            )
            entry(
                "OEBPS/content.opf",
                """<?xml version="1.0" encoding="utf-8"?>
                <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                    <dc:title>El libro de prueba</dc:title>
                    <dc:creator>Ada de Mileto</dc:creator>
                  </metadata>
                  <manifest>
                    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
                    <item id="cap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
                  </manifest>
                  <spine>
                    <itemref idref="cap1"/>
                  </spine>
                </package>""",
            )
            entry(
                "OEBPS/chapter1.xhtml",
                """<?xml version="1.0" encoding="utf-8"?>
                <html xmlns="http://www.w3.org/1999/xhtml"><head><title>Cap</title></head>
                <body><h1>Capítulo uno</h1><p>Primer párrafo con varias palabras.</p>
                <blockquote>Una cita breve.</blockquote><ul><li>Elemento uno</li></ul></body></html>""",
            )
        }
        return file
    }

    @Test
    fun `parses metadata, spine blocks and skips nav`() {
        val file = minimalEpub()
        try {
            val doc = EpubParser.parse(file)
            assertEquals("El libro de prueba", doc.title)
            assertEquals("Ada de Mileto", doc.author)
            assertEquals(1, doc.pages.size)
            val blocks = doc.pages[0].blocks
            assertEquals(BlockKind.H1, blocks[0].kind)
            assertEquals("Capítulo uno", blocks[0].text)
            assertTrue(blocks.any { it.kind == BlockKind.P && it.text.contains("Primer párrafo") })
            assertTrue(blocks.any { it.kind == BlockKind.QUOTE })
            assertTrue(blocks.any { it.kind == BlockKind.LI })
        } finally {
            file.delete()
        }
    }

    @Test
    fun `rejects xml with doctype or entities`() {
        val file = File.createTempFile("athena-dtd", ".epub")
        try {
            ZipOutputStream(file.outputStream()).use { zip ->
                zip.putNextEntry(ZipEntry("META-INF/container.xml"))
                zip.write(
                    """<?xml version="1.0"?>
                    <!DOCTYPE container [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
                    <container>&xxe;</container>""".toByteArray(Charsets.UTF_8)
                )
                zip.closeEntry()
            }
            val error = assertThrows(IOException::class.java) { EpubParser.parse(file) }
            assertTrue(error.message.orEmpty().contains("DTD"))
        } finally {
            file.delete()
        }
    }
}
