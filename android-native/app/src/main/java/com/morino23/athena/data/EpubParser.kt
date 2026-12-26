package com.morino23.athena.data

import com.morino23.athena.core.BlockKind
import com.morino23.athena.core.EpubBlock
import com.morino23.athena.core.EpubLimits
import com.morino23.athena.core.EpubPage
import com.morino23.athena.core.paginateEpub
import com.morino23.athena.core.splitLongTextBlocks
import com.morino23.athena.core.wordCount
import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import org.jsoup.nodes.Node
import org.jsoup.nodes.TextNode
import org.w3c.dom.Document
import java.io.File
import java.io.IOException
import java.io.StringReader
import java.net.URLDecoder
import java.util.zip.ZipFile
import javax.xml.parsers.DocumentBuilderFactory
import org.xml.sax.InputSource
import javax.xml.XMLConstants

data class EpubDocument(
    val title: String?,
    val author: String?,
    val pages: List<EpubPage>,
    val coverBytes: ByteArray?,
    val coverExtension: String?,
)

private data class ManifestItem(
    val id: String,
    val href: String,
    val mediaType: String,
    val properties: List<String>,
)

/**
 * Native EPUB parser. It ports the reading rules of src/core/epub.ts:
 * container -> OPF -> spine, sanitized text blocks, cover and 320-word pages.
 * The first milestone keeps text + images; rich inline markup is rendered as
 * plain text and can be layered on later without changing the pagination.
 */
object EpubParser {
    private const val MAX_TEXT_ENTRY_BYTES = 4 * 1024 * 1024
    private const val MAX_TEXT_TOTAL_BYTES = 64 * 1024 * 1024
    private val skipTags = setOf("script", "style", "svg", "link", "meta", "head", "audio", "video", "iframe", "noscript")
    private val containerTags = setOf(
        "div", "section", "article", "main", "body", "header", "footer", "aside",
        "figure", "ul", "ol", "dl", "table", "tr", "td", "th", "tbody", "thead", "details",
    )

    fun parse(file: File): EpubDocument {
        ZipFile(file).use { zip ->
            val textBudget = intArrayOf(MAX_TEXT_TOTAL_BYTES)
            val containerXml = readZipText(zip, "META-INF/container.xml", textBudget)
                ?: throw IOException("EPUB is missing META-INF/container.xml")
            val containerDoc = parseXml(containerXml)
            val rootfiles = containerDoc.elementsByLocalName("rootfile")
            val opfPath = rootfiles.firstOrNull()?.getAttribute("full-path")?.takeIf { it.isNotBlank() }
                ?: throw IOException("EPUB does not declare its OPF file")
            val opfText = readZipText(zip, opfPath, textBudget) ?: throw IOException("EPUB OPF file is missing")
            val opf = parseXml(opfText)
            val manifest = linkedMapOf<String, ManifestItem>()
            for (item in opf.elementsByLocalName("item")) {
                val id = item.getAttribute("id").takeIf { it.isNotBlank() } ?: continue
                val href = item.getAttribute("href").takeIf { it.isNotBlank() } ?: continue
                manifest[id] = ManifestItem(
                    id = id,
                    href = resolveInZip(opfPath, href),
                    mediaType = item.getAttribute("media-type") ?: "",
                    properties = (item.getAttribute("properties") ?: "").split(Regex("\\s+")).filter { it.isNotBlank() },
                )
            }
            val spine = opf.elementsByLocalName("itemref")
                .mapNotNull { it.getAttribute("idref").takeIf { id -> id.isNotBlank() } }
                .mapNotNull { manifest[it] }
                .filter { isDocItem(it) && "nav" !in it.properties }

            val chapters = mutableListOf<List<EpubBlock>>()
            val budget = intArrayOf(EpubLimits.IMAGE_BUDGET_BYTES)
            for (item in spine) {
                val raw = readZipText(zip, item.href, textBudget) ?: continue
                val body = Jsoup.parse(raw).body() ?: continue
                val blocks = mutableListOf<EpubBlock>()
                collectBlocks(body, 0, item.href, zip, blocks, budget)
                if (blocks.isEmpty()) continue
                chapters += splitLongTextBlocks(blocks)
            }
            if (chapters.isEmpty()) throw IOException("EPUB has no readable text")

            val coverItem = findCoverItem(opf, manifest)
            val coverBytes = coverItem?.let { item ->
                if (item.href.lowercase().endsWith(".svg")) null else readZipBytes(zip, item.href, EpubLimits.MAX_IMAGE_BYTES)
            }
            return EpubDocument(
                title = dcValue(opf, "title"),
                author = dcValue(opf, "creator"),
                pages = paginateEpub(chapters),
                coverBytes = coverBytes,
                coverExtension = coverItem?.href?.substringAfterLast('.', "jpg")?.lowercase(),
            )
        }
    }

    private fun isDocItem(item: ManifestItem): Boolean {
        val m = item.mediaType.lowercase()
        val h = item.href.lowercase()
        return m.contains("xhtml") || m.contains("html") || h.endsWith(".xhtml") || h.endsWith(".html") || h.endsWith(".htm")
    }

    private fun parseXml(text: String): Document {
        if (Regex("<!(DOCTYPE|ENTITY)", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            throw IOException("EPUB XML with DTD or entities is not allowed")
        }
        val factory = DocumentBuilderFactory.newInstance()
        factory.isNamespaceAware = true
        runCatching { factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true) }
        runCatching { factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
        runCatching { factory.setFeature("http://xml.org/sax/features/external-general-entities", false) }
        runCatching { factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
        runCatching { factory.isExpandEntityReferences = false }
        runCatching { factory.isXIncludeAware = false }
        return factory.newDocumentBuilder().parse(InputSource(StringReader(text)))
    }

    private fun Document.elementsByLocalName(name: String): List<org.w3c.dom.Element> {
        val nodes = getElementsByTagNameNS("*", name)
        if (nodes.length > 0) return (0 until nodes.length).map { nodes.item(it) as org.w3c.dom.Element }
        val plain = getElementsByTagName(name)
        return (0 until plain.length).map { plain.item(it) as org.w3c.dom.Element }
    }

    private fun dcValue(opf: Document, localName: String): String? {
        val metadata = opf.elementsByLocalName("metadata").firstOrNull() ?: opf.documentElement
        val all = metadata.getElementsByTagName("*")
        for (i in 0 until all.length) {
            val el = all.item(i) as? org.w3c.dom.Element ?: continue
            val name = el.localName ?: el.tagName.substringAfter(':')
            if (name.equals(localName, ignoreCase = true)) {
                val value = el.textContent?.replace(Regex("\\s+"), " ")?.trim()
                if (!value.isNullOrEmpty()) return value
            }
        }
        return null
    }

    private fun findCoverItem(opf: Document, manifest: Map<String, ManifestItem>): ManifestItem? {
        manifest.values.firstOrNull { "cover-image" in it.properties }?.let { return it }
        for (meta in opf.elementsByLocalName("meta")) {
            if (meta.getAttribute("name") == "cover") {
                val id = meta.getAttribute("content")
                manifest[id]?.let { return it }
            }
        }
        return manifest["cover"]
    }

    private fun resolveInZip(basePath: String, href: String): String {
        val clean = URLDecoder.decode(href.substringBefore('#'), "UTF-8").replace('+', ' ')
        if (clean.startsWith("/")) return clean.trimStart('/')
        val baseDir = if (basePath.endsWith("/")) basePath else basePath.substringBeforeLast('/', "")
        val parts = mutableListOf<String>()
        (if (baseDir.isBlank()) emptyList() else baseDir.split('/')).plus(clean.split('/')).forEach { part ->
            when (part) {
                "", "." -> Unit
                ".." -> if (parts.isNotEmpty()) parts.removeAt(parts.lastIndex)
                else -> parts += part
            }
        }
        return parts.joinToString("/")
    }

    private fun readZipText(zip: ZipFile, path: String, budget: IntArray): String? {
        val entry = zip.getEntry(path) ?: return null
        if (entry.size > MAX_TEXT_ENTRY_BYTES) return null
        return runCatching {
            zip.getInputStream(entry).use { input ->
                val bytes = input.readNBytesCompat(MAX_TEXT_ENTRY_BYTES + 1)
                if (bytes.isEmpty() || bytes.size > MAX_TEXT_ENTRY_BYTES) return@runCatching null
                if (bytes.size > budget[0]) return@runCatching null
                budget[0] -= bytes.size
                String(bytes, Charsets.UTF_8)
            }
        }.getOrNull()
    }

    private fun readZipBytes(zip: ZipFile, path: String, maxBytes: Int): ByteArray? {
        val entry = zip.getEntry(path) ?: return null
        if (entry.size > maxBytes) return null
        return runCatching {
            zip.getInputStream(entry).use { input ->
                val out = input.readNBytesCompat(maxBytes + 1)
                if (out.isEmpty() || out.size > maxBytes) null else out
            }
        }.getOrNull()
    }

    private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
            val n = read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            total += n
            if (total > limit) break
        }
        return out.toByteArray()
    }

    private fun collectBlocks(
        node: Node,
        depth: Int,
        chapterHref: String,
        zip: ZipFile,
        out: MutableList<EpubBlock>,
        budget: IntArray,
    ) {
        if (depth > 24) return
        for (child in node.childNodes()) {
            when (child) {
                is TextNode -> {
                    val t = child.text().trim()
                    if (t.length >= 3) out += EpubBlock(BlockKind.P, t, wordCount(t))
                }
                is Element -> {
                    val tag = child.tagName().lowercase()
                    if (tag in skipTags) continue
                    if (tag == "img") {
                        addImage(child, chapterHref, zip, out, budget)
                        continue
                    }
                    val kind = kindFor(tag)
                    if (kind != null) {
                        val clean = child.text().replace(Regex("\\s+"), " ").trim()
                        val words = wordCount(clean)
                        if (words > 0) out += EpubBlock(kind, clean, words)
                        for (img in child.select("img")) addImage(img, chapterHref, zip, out, budget)
                        continue
                    }
                    if (tag in containerTags || tag !in skipTags) {
                        collectBlocks(child, depth + 1, chapterHref, zip, out, budget)
                    }
                }
            }
        }
    }

    private fun kindFor(tag: String): BlockKind? = when (tag) {
        "h1" -> BlockKind.H1
        "h2" -> BlockKind.H2
        "h3" -> BlockKind.H3
        "h4", "h5", "h6" -> BlockKind.H4
        "p", "pre", "figcaption", "dt", "dd" -> BlockKind.P
        "blockquote" -> BlockKind.QUOTE
        "li" -> BlockKind.LI
        else -> null
    }

    private fun addImage(img: Element, chapterHref: String, zip: ZipFile, out: MutableList<EpubBlock>, budget: IntArray) {
        val src = img.attr("src").takeIf { it.isNotBlank() } ?: return
        if (src.startsWith("data:")) return
        val path = resolveInZip(chapterHref, src)
        val bytes = readZipBytes(zip, path, EpubLimits.MAX_IMAGE_BYTES) ?: return
        if (bytes.size > budget[0]) return
        budget[0] -= bytes.size
        out += EpubBlock(
            kind = BlockKind.IMG,
            words = EpubLimits.IMAGE_WORDS,
            imageBytes = bytes,
            imageExtension = path.substringAfterLast('.', "jpg").lowercase(),
            alt = img.attr("alt"),
        )
    }
}
