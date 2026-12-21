package com.morino23.athena.ui.teleprompter

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.SystemClock
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.AbsoluteSizeSpan
import android.text.style.StyleSpan
import android.view.View
import android.view.MotionEvent
import androidx.core.content.res.ResourcesCompat
import com.morino23.athena.R
import com.morino23.athena.core.BlockKind
import com.morino23.athena.core.TeleprompterTiming
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Native teleprompter surface.
 *
 * The web version mutated thousands of spans and a React tree per letter.
 * Here the page is laid out once with StaticLayout (text blocks only) and the
 * hot path is a single Canvas draw: dim layout + clipped ink layout, plus a
 * smooth camera scroll. Timing comes from the pure core engine.
 */
class TeleprompterView(context: Context) : View(context) {
    var onProgress: ((Int) -> Unit)? = null
    var onPageFinished: (() -> Unit)? = null
    /** The finger took over: the screen pauses its play button to match. */
    var onUserPause: (() -> Unit)? = null

    private val density = resources.displayMetrics.density
    private val scaledDensity = resources.displayMetrics.scaledDensity
    private val horizontalPadding = (24f * density).roundToInt()
    private val contentTop = (18f * density).roundToInt()

    private val literata: Typeface = ResourcesCompat.getFont(context, R.font.literata) ?: Typeface.SERIF
    private val dimPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = literata
        color = 0xFF8A7D69.toInt()
    }
    private val inkPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = literata
        color = 0xFFEDE4D3.toInt()
    }
    private val accentPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2f * density
        strokeCap = Paint.Cap.ROUND
    }

    private var bgColor = 0xFF2A241C.toInt()
    private var inkColor = 0xFFEDE4D3.toInt()
    private var mutedColor = 0xFF8A7D69.toInt()
    private var accentColor = 0xFFD6AE62.toInt()

    private var contentKey: Any? = null
    private var pendingBlocks: List<TeleprompterTiming.TeleprompterBlock> = emptyList()
    private var stream: TeleprompterTiming.TeleprompterStream? = null
    private var dimLayout: StaticLayout? = null
    private var inkLayout: StaticLayout? = null
    private var layoutEndByCursor: IntArray = IntArray(1)
    private var layoutStartByCursor: IntArray = IntArray(1)
    private var layoutTextLength = 0
    private var headingEndByStart: Map<Int, Int> = emptyMap()
    private var headingPxByStart: Map<Int, Float> = emptyMap()
    private var bodyPx = 19f
    private var headingAnimChar = -1
    private var headingAnimEnd = 0
    private var headingAnimElapsed = 0f
    private var sweepStart = -1
    private var sweepEnd = -1
    private var sweepElapsed = 0f
    private var sweepDurationMs = 1f
    private val pops = ArrayDeque<LetterPop>()
    private var lastLitEnd = 0
    private var popClock = 0f
    private var downY = 0f
    private var downScroll = 0f
    private var panning = false
    private var panMoved = false

    private data class LetterPop(val start: Int, val end: Int, val born: Float)

    private var cursor = 0
    private var playing = false
    private var finished = false
    private var wps = 2.5f
    private var fontScale = 1f
    private var porFrase = true
    private var sound = true
    private var instant = false
    private var guideStyle = "foco"
    private var headingStyle = "coreografiados"
    private var backgroundBitmap: Bitmap? = null
    private var backgroundFilter = 55
    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG).apply { alpha = 120 }
    private var toneGenerator: ToneGenerator? = null
    private var nextActionAt = 0L
    private var lastFrame = 0L
    private var frameScheduled = false
    private var scrollY = 0f
    private var lastPercent = -1
    private var pendingStartCursor = -1
    private var builtWidth = 0

    private val frameRunnable = Runnable {
        frameScheduled = false
        onFrame()
    }

    init {
        setBackgroundColor(bgColor)
        isClickable = true
    }

    fun setColors(background: Int, ink: Int, muted: Int, accent: Int) {
        if (bgColor == background && inkColor == ink && mutedColor == muted && accentColor == accent) return
        bgColor = background
        inkColor = ink
        mutedColor = muted
        accentColor = accent
        setBackgroundColor(bgColor)
        applyInkColors()
        invalidate()
    }

    private fun applyInkColors() {
        dimPaint.color = mutedColor
        inkPaint.color = inkColor
        accentPaint.color = accentColor
        // StaticLayout keeps its own copy of the TextPaint in several Android
        // versions; rebuild if the layout already exists so the color applies.
        if (pendingBlocks.isNotEmpty() && builtWidth > 0) buildLayout()
        invalidate()
    }

    fun setContent(
        key: Any,
        blocks: List<TeleprompterTiming.TeleprompterBlock>,
        startCursor: Int = 0,
    ) {
        if (contentKey == key) return
        contentKey = key
        pendingBlocks = blocks
        cursor = 0
        pendingStartCursor = startCursor.coerceAtLeast(0)
        finished = false
        nextActionAt = 0L
        scrollY = 0f
        lastPercent = -1
        headingAnimChar = -1
        headingAnimElapsed = 0f
        sweepStart = -1
        sweepElapsed = 0f
        pops.clear()
        lastLitEnd = 0
        popClock = 0f
        if (width > 0) buildLayout()
        notifyProgress()
        if (playing) beginPlayback()
        invalidate()
    }

    fun setPlaying(value: Boolean) {
        if (playing == value) return
        playing = value
        if (playing && !finished) {
            beginPlayback()
        } else {
            nextActionAt = 0L
            scheduleFrame()
        }
    }

    fun currentCursor(): Int = cursor

    fun setWps(value: Float) {
        if (wps == value) return
        wps = value
    }

    fun setFontScale(value: Float) {
        if (fontScale == value) return
        fontScale = value
        if (pendingBlocks.isNotEmpty() && builtWidth > 0) {
            buildLayout()
            scheduleFrame()
        }
    }

    fun setPorFrase(value: Boolean) {
        if (porFrase == value) return
        porFrase = value
        if (pendingBlocks.isNotEmpty() && builtWidth > 0) {
            buildLayout()
            scheduleFrame()
        }
    }

    fun setSound(value: Boolean) {
        sound = value
    }

    fun setInstant(value: Boolean) {
        if (instant == value) return
        instant = value
        if (instant && playing && !finished) beginPlayback()
    }

    fun setGuideStyle(value: String) {
        val safe = if (value == "barrido") "barrido" else "foco"
        if (guideStyle == safe) return
        guideStyle = safe
        invalidate()
    }

    fun setHeadingStyle(value: String) {
        val safe = if (value == "texto") "texto" else "coreografiados"
        if (headingStyle == safe) return
        headingStyle = safe
        headingAnimChar = -1
        if (pendingBlocks.isNotEmpty() && builtWidth > 0) {
            buildLayout()
            scheduleFrame()
        }
    }

    fun setBackground(bitmap: Bitmap?) {
        if (backgroundBitmap === bitmap) return
        backgroundBitmap = bitmap
        invalidate()
    }

    fun setBackgroundFilter(value: Int) {
        val safe = value.coerceIn(0, 100)
        if (backgroundFilter == safe) return
        backgroundFilter = safe
        invalidate()
    }

    fun release() {
        playing = false
        removeCallbacks(frameRunnable)
        frameScheduled = false
        toneGenerator?.release()
        toneGenerator = null
    }

    private fun beginPlayback() {
        if (dimLayout == null && width > 0) buildLayout()
        if (stream == null) return
        if (instant) {
            val s = stream ?: return
            cursor = s.steps.size
            scrollY = 0f
            notifyProgress()
            finishPage()
            invalidate()
            return
        }
        val now = SystemClock.uptimeMillis()
        nextActionAt = now + max(1L, currentWaitMs().roundToLong())
        lastFrame = now
        scheduleFrame()
    }

    private fun currentWaitMs(): Double {
        val s = stream ?: return 40.0
        if (cursor >= s.steps.size) return 40.0
        return delayFor(s, cursor)
    }

    private fun delayFor(s: TeleprompterTiming.TeleprompterStream, idx: Int): Double {
        val step = s.steps.getOrNull(idx) ?: return 40.0
        return step.holdMs?.toDouble() ?: (step.units * TeleprompterTiming.msPerUnit(wps.toDouble()))
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w > 0 && (builtWidth != w || dimLayout == null)) {
            builtWidth = w
            if (pendingBlocks.isNotEmpty()) buildLayout()
            scheduleFrame()
        }
    }

    private fun buildLayout() {
        val textWidth = width - horizontalPadding * 2
        if (textWidth <= 0) return
        if (pendingBlocks.isEmpty()) {
            stream = null
            dimLayout = null
            inkLayout = null
            layoutEndByCursor = IntArray(1)
            layoutStartByCursor = IntArray(1)
            layoutTextLength = 0
            headingEndByStart = emptyMap()
            return
        }
        val bodyPx = 19f * scaledDensity * fontScale
        val stream = TeleprompterTiming.buildStream(pendingBlocks, porFrase = porFrase)
        val sb = SpannableStringBuilder()
        val endByCursor = IntArray(stream.steps.size + 1)
        val startByCursor = IntArray(stream.steps.size + 1)
        val headingEnds = mutableMapOf<Int, Int>()
        val headingPx = mutableMapOf<Int, Float>()

        for ((idx, block) in stream.blocks.withIndex()) {
            if (idx > 0) sb.append("\n\n")
            if (block.kind == BlockKind.LI) sb.append("•  ")
            val textStart = sb.length
            sb.append(block.text)
            val textEnd = sb.length
            if (block.heading) {
                // In "texto" mode headings keep their size/weight but light
                // letter by letter like the body instead of jumping whole.
                if (headingStyle != "texto") {
                    headingEnds[block.start] = block.start + block.length
                }
                val factor = when (block.kind) {
                    BlockKind.H1 -> 1.62f
                    BlockKind.H2 -> 1.42f
                    BlockKind.H3 -> 1.26f
                    else -> 1.14f
                }
                headingPx[block.start] = bodyPx * factor
                sb.setSpan(
                    AbsoluteSizeSpan((bodyPx * factor).roundToInt(), false),
                    textStart, textEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                )
                sb.setSpan(StyleSpan(Typeface.BOLD), textStart, textEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else if (block.kind == BlockKind.QUOTE) {
                sb.setSpan(StyleSpan(Typeface.ITALIC), textStart, textEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            for (word in TeleprompterTiming.wordRanges(block.text)) {
                val from = block.start + word.start
                val to = block.start + word.end
                for (stepIdx in from until to) {
                    // Per-character frontier: letters light one by one and the
                    // canvas fades the newest ones with a gradient, like the
                    // desktop column, instead of snapping the whole word.
                    if (stepIdx + 1 < endByCursor.size) {
                        endByCursor[stepIdx + 1] = textStart + (stepIdx - block.start) + 1
                    }
                    if (stepIdx + 1 < startByCursor.size) {
                        startByCursor[stepIdx + 1] = textStart + word.start
                    }
                }
            }
        }
        // Cursors in gaps inherit the previous end so the highlight never
        // jumps backwards between blocks or inside punctuation runs.
        var carry = 0
        for (i in endByCursor.indices) {
            if (endByCursor[i] < carry) endByCursor[i] = carry else carry = endByCursor[i]
        }
        dimPaint.textSize = bodyPx
        inkPaint.textSize = bodyPx
        this.bodyPx = bodyPx
        dimPaint.color = mutedColor
        inkPaint.color = inkColor
        dimLayout = buildStatic(sb, dimPaint, textWidth)
        inkLayout = buildStatic(sb, inkPaint, textWidth)
        this.stream = stream
        layoutEndByCursor = endByCursor
        layoutStartByCursor = startByCursor
        layoutTextLength = sb.length
        headingEndByStart = headingEnds
        headingPxByStart = headingPx
        lastFrame = 0L
        if (pendingStartCursor >= 0) {
            cursor = pendingStartCursor.coerceIn(0, stream.steps.size)
            pendingStartCursor = -1
            lastLitEnd = layoutEndForCursor(cursor)
            lastPercent = -1
        }
        if (cursor > 0) scrollY = targetScrollFor(cursor)
        invalidate()
    }

    private fun buildStatic(text: CharSequence, paint: TextPaint, width: Int): StaticLayout {
        return StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setLineSpacing(0f, 1.72f)
            .setIncludePad(false)
            .setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY)
            .build()
    }

    private fun scheduleFrame() {
        if (frameScheduled) return
        val target = if (instant && finished) 0f else targetScrollFor(cursor)
        if (!playing && abs(target - scrollY) < 0.25f) {
            invalidate()
            return
        }
        frameScheduled = true
        postOnAnimation(frameRunnable)
    }

    private fun onFrame() {
        val layout = inkLayout
        if (layout == null) return
        val now = SystemClock.uptimeMillis()
        if (lastFrame == 0L) lastFrame = now
        val dt = (now - lastFrame).coerceIn(0L, 100L).toFloat()
        lastFrame = now

        if (playing && !finished) {
            if (headingAnimChar >= 0) {
                headingAnimElapsed += dt
                if (headingAnimElapsed >= headingFadeMs()) headingAnimChar = -1
            }
            if (sweepStart >= 0) sweepElapsed += dt
            popClock += dt
            while (pops.isNotEmpty() && popClock - pops.first().born > TeleprompterTiming.LETTER_POP_MS.toFloat()) {
                pops.removeFirst()
            }
        }

        if (playing && !finished) {
            if (nextActionAt == 0L) nextActionAt = now + max(1L, currentWaitMs().roundToLong())
            var guard = 0
            while (playing && !finished && now >= nextActionAt && guard < 4) {
                guard += 1
                processStep(now)
            }
        }

        val target = targetScrollFor(cursor)
        if (abs(target - scrollY) > 0.2f) {
            val alpha = 1f - exp(-dt / 90f)
            scrollY += (target - scrollY) * alpha
            if (abs(target - scrollY) < 0.25f) scrollY = target
        } else {
            scrollY = target
        }
        invalidate()
        if (playing && !finished) {
            scheduleFrame()
        } else if (abs(target - scrollY) > 0.25f) {
            scheduleFrame()
        }
    }

    private fun processStep(now: Long) {
        val s = stream ?: return
        if (cursor >= s.steps.size) {
            finishPage()
            return
        }
        val headingEnd = headingEndByStart[cursor]
        if (headingEnd != null) {
            headingAnimChar = cursor
            headingAnimEnd = headingEnd
            headingAnimElapsed = 0f
            cursor = headingEnd
            lastLitEnd = layoutEndForCursor(cursor)
            val nextDelay = if (cursor < s.steps.size) delayFor(s, cursor) else 40.0
            val wait = max(TeleprompterTiming.headingHoldMs(wps.toDouble()), nextDelay)
            nextActionAt = now + max(1L, wait.roundToLong())
        } else {
            cursor += 1
            val wordStart = layoutStartByCursor.getOrElse(cursor) { 0 }
            if (cursor > 0 && wordStart != layoutStartByCursor.getOrElse(cursor - 1) { -1 }) {
                sweepStart = cursor - 1
                var we = cursor
                while (we + 1 < layoutStartByCursor.size && layoutStartByCursor[we + 1] == wordStart) we += 1
                sweepEnd = we
                sweepElapsed = 0f
                sweepDurationMs =
                    TeleprompterTiming.wordSweepMs(s.steps, sweepStart, sweepEnd, wps.toDouble()).toFloat()
            }
            val stepChar = s.steps.getOrNull(cursor - 1)?.char
            if (sound && stepChar != null && !stepChar.isBlank()) tick()
            val litEnd = layoutEndForCursor(cursor)
            if (litEnd != lastLitEnd) {
                pops.addLast(LetterPop(lastLitEnd, litEnd, popClock))
                lastLitEnd = litEnd
            }
            if (cursor >= s.steps.size) {
                nextActionAt = now + 40L
            } else {
                nextActionAt = now + max(1L, delayFor(s, cursor).roundToLong())
            }
        }
        notifyProgress()
    }

    private fun finishPage() {
        if (finished) return
        finished = true
        nextActionAt = 0L
        onProgress?.invoke(100)
        onPageFinished?.invoke()
    }

    private fun tick() {
        runCatching {
            val generator = toneGenerator ?: ToneGenerator(AudioManager.STREAM_MUSIC, 30).also {
                toneGenerator = it
            }
            generator.startTone(ToneGenerator.TONE_PROP_BEEP, 12)
        }
    }

    private fun notifyProgress() {
        val s = stream ?: return
        val percent = if (s.steps.isEmpty()) 100 else ((cursor.toLong() * 100) / s.steps.size).toInt()
        if (percent != lastPercent) {
            lastPercent = percent
            onProgress?.invoke(percent.coerceIn(0, 100))
        }
    }

    private fun targetScrollFor(atCursor: Int): Float {
        val layout = inkLayout ?: return 0f
        val lit = layoutEndForCursor(atCursor)
        val line = if (lit <= 0) 0 else layout.getLineForOffset((lit - 1).coerceAtMost(max(0, layoutTextLength - 1)))
        val lineTop = (contentTop + layout.getLineTop(line)).toFloat()
        return max(0f, lineTop - height * 0.4f)
    }

    private fun layoutEndForCursor(atCursor: Int): Int {
        val idx = atCursor.coerceIn(0, layoutEndByCursor.size - 1)
        return layoutEndByCursor[idx]
    }

    private fun headingFadeMs(): Float = TeleprompterTiming.headingFadeMs(wps.toDouble()).toFloat()

    private fun maxScroll(): Float {
        val ink = inkLayout ?: return 0f
        return max(0f, contentTop + ink.height - height * 0.5f)
    }

    /**
     * The finger can pan the column up to re-read what slipped by: dragging
     * pauses the engine and moves the view; releasing leaves it parked there
     * until play resumes, and the camera then glides back to the frontier.
     */
    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downY = event.y
                downScroll = scrollY
                panning = true
                panMoved = false
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (!panning) return false
                val dy = event.y - downY
                if (!panMoved && abs(dy) > 12f * density) {
                    panMoved = true
                    if (playing) {
                        playing = false
                        nextActionAt = 0L
                        onUserPause?.invoke()
                    }
                }
                if (panMoved) {
                    scrollY = (downScroll + dy).coerceIn(0f, maxScroll())
                    invalidate()
                }
                return true
            }
            MotionEvent.ACTION_UP -> {
                val moved = panMoved
                panning = false
                // Sin arrastre es un tap: alterna el chrome (antes se consumía
                // y el listener de click nunca llegaba a ejecutarse).
                if (!moved) performClick()
                return true
            }
            MotionEvent.ACTION_CANCEL -> {
                panning = false
                return panMoved
            }
        }
        return super.onTouchEvent(event)
    }

    /** Line box of the heading that is still rising/fading, in layout coords. */
    private fun activeHeadingRect(): RectF? {
        if (headingAnimChar < 0) return null
        val ink = inkLayout ?: return null
        val first = ink.getLineForOffset(headingAnimChar.coerceIn(0, max(0, layoutTextLength - 1)))
        val last = ink.getLineForOffset((headingAnimEnd - 1).coerceIn(0, max(0, layoutTextLength - 1)))
        return RectF(0f, ink.getLineTop(first).toFloat(), ink.width.toFloat(), ink.getLineBottom(last).toFloat())
    }

    /**
     * Heading choreography ported from the web column: the block settles from
     * slightly below while its ink fades from dim to full, so the title rises
     * and changes colour instead of popping in.
     */
    private fun drawEnteringHeading(canvas: Canvas, rect: RectF) {
        val ink = inkLayout ?: return
        val enter = TeleprompterTiming.HEADING_ENTER_MS.toFloat()
        val rise = 0.3f * (headingPxByStart[headingAnimChar] ?: bodyPx) *
            (1f - TeleprompterTiming.easeOut((headingAnimElapsed / enter).toDouble()).toFloat())
        val alpha = (255 * (0.78 + 0.22 * TeleprompterTiming.easeOut((headingAnimElapsed / headingFadeMs()).toDouble())))
            .toInt().coerceIn(0, 255)
        canvas.save()
        canvas.translate(0f, rise)
        canvas.saveLayerAlpha(null, alpha)
        canvas.clipRect(rect)
        ink.draw(canvas)
        canvas.restore()
        canvas.restore()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        backgroundBitmap?.let { bmp ->
            if (bmp.width > 0 && bmp.height > 0 && width > 0 && height > 0) {
                val scale = max(
                    width.toFloat() / bmp.width,
                    height.toFloat() / bmp.height,
                )
                val dx = (width - bmp.width * scale) / 2f
                val dy = (height - bmp.height * scale) / 2f
                canvas.save()
                canvas.translate(dx, dy)
                canvas.scale(scale, scale)
                canvas.drawBitmap(bmp, 0f, 0f, bitmapPaint)
                canvas.restore()
                val alpha = (100 + 0.9f * backgroundFilter).toInt().coerceIn(0, 220)
                canvas.drawColor(android.graphics.Color.argb(alpha, 0, 0, 0))
            }
        }
        val dim = dimLayout ?: return
        val ink = inkLayout ?: return
        canvas.save()
        canvas.translate(horizontalPadding.toFloat(), contentTop - scrollY)

        val headingRect = activeHeadingRect()
        if (headingRect != null) {
            val exclude = Path()
            exclude.fillType = Path.FillType.EVEN_ODD
            exclude.addRect(0f, 0f, ink.width.toFloat(), ink.height.toFloat(), Path.Direction.CW)
            exclude.addRect(headingRect, Path.Direction.CW)
            canvas.save()
            canvas.clipPath(exclude)
        }
        dim.draw(canvas)
        val litEnd = layoutEndForCursor(cursor)
        val baseEnd = pops.firstOrNull()?.start ?: litEnd
        if (baseEnd > 0) {
            val offset = (baseEnd - 1).coerceIn(0, max(0, layoutTextLength - 1))
            val line = ink.getLineForOffset(offset)
            val lineTop = ink.getLineTop(line)
            val lineBottom = ink.getLineBottom(line)
            val lineLeft = ink.getLineLeft(line)
            val lineRight = ink.getLineRight(line)
            val lineEnd = ink.getLineEnd(line)
            val xEnd = if (baseEnd >= lineEnd) lineRight else ink.getPrimaryHorizontal(baseEnd).coerceIn(lineLeft, lineRight)
            val clip = Path()
            if (lineTop > 0) clip.addRect(0f, 0f, ink.width.toFloat(), lineTop.toFloat(), Path.Direction.CW)
            clip.addRect(lineLeft, lineTop.toFloat(), xEnd, lineBottom.toFloat(), Path.Direction.CW)
            canvas.save()
            canvas.clipPath(clip)
            ink.draw(canvas)
            canvas.restore()
        }
        // Letters still in flight: each one pops up a touch and completes its
        // colour from dim to full, one by one, like the desktop column.
        for (pop in pops) {
            val age = popClock - pop.born
            val t = (age / TeleprompterTiming.LETTER_POP_MS.toFloat()).coerceIn(0f, 1f)
            val enter = (age / TeleprompterTiming.LETTER_ENTER_MS.toFloat()).coerceIn(0f, 1f)
            val alpha = (255 * (0.25 + 0.75 * TeleprompterTiming.easeOut(t.toDouble()))).toInt().coerceIn(0, 255)
            val rise = (TeleprompterTiming.LETTER_RISE_EM.toFloat() * bodyPx *
                (1f - TeleprompterTiming.easeOut(enter.toDouble()).toFloat()))
            val first = ink.getLineForOffset(pop.start.coerceIn(0, max(0, layoutTextLength - 1)))
            val last = ink.getLineForOffset((pop.end - 1).coerceIn(0, max(0, layoutTextLength - 1)))
            val x1 = ink.getPrimaryHorizontal(pop.start)
            val x2 = ink.getPrimaryHorizontal(pop.end.coerceAtMost(layoutTextLength))
            canvas.save()
            canvas.translate(0f, rise)
            canvas.saveLayerAlpha(null, alpha)
            canvas.clipRect(x1, ink.getLineTop(first).toFloat(), x2, ink.getLineBottom(last).toFloat())
            ink.draw(canvas)
            canvas.restore()
            canvas.restore()
        }
        if (headingRect != null) {
            canvas.restore()
            drawEnteringHeading(canvas, headingRect)
        }
        if (guideStyle == "barrido") {
            val idx = cursor.coerceIn(0, layoutEndByCursor.size - 1)
            val start = layoutStartByCursor.getOrElse(idx) { 0 }
            val end = layoutEndByCursor.getOrElse(idx) { 0 }
            if (end > start) {
                val line = ink.getLineForOffset((end - 1).coerceAtLeast(0))
                val bottom = ink.getLineBottom(line).toFloat()
                val x1 = ink.getPrimaryHorizontal(start)
                val x2Full = ink.getPrimaryHorizontal(end.coerceAtMost(layoutTextLength))
                val progress = if (sweepStart >= 0 && sweepDurationMs > 0f) {
                    (sweepElapsed / sweepDurationMs).coerceIn(0f, 1f)
                } else {
                    1f
                }
                val x2 = x1 + (x2Full - x1) * progress
                canvas.drawLine(x1, bottom + 3f * density, x2, bottom + 3f * density, accentPaint)
            }
        }
        canvas.restore()

        if (guideStyle == "foco") {
            // Focus guide: two quiet side ticks at the 40% reading line.
            val y = height * 0.4f
            val tick = 10f * density
            val inset = 8f * density
            canvas.drawLine(inset, y - tick, inset, y + tick, accentPaint)
            canvas.drawLine(width - inset, y - tick, width - inset, y + tick, accentPaint)
        }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        removeCallbacks(frameRunnable)
        frameScheduled = false
        toneGenerator?.release()
        toneGenerator = null
    }
}
