package com.bookshelf.reader

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils

/**
 * Ink's and Paper's cover for a book that has none, as the Round 1 boards draw one: the title
 * set in the theme's serif on a deep tone picked from the title, the author's surname in spaced
 * capitals at the foot. Classic keeps its library icon.
 */
class TypesetCover(
    private val title: String,
    author: String,
    private val serif: Typeface,
    private val sans: Typeface,
) : Drawable() {
    internal val tone: Tone = toneFor(title)
    internal val surname: String = surnameOf(author)

    private val ground = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tone.ground }
    private val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = tone.ink; typeface = serif }
    private val authorPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = tone.ink; alpha = 0xcc; typeface = sans; letterSpacing = .12f
    }
    private var layout: StaticLayout? = null
    private var laidOutFor = 0

    override fun draw(canvas: Canvas) {
        val b = bounds
        if (b.isEmpty) return
        canvas.drawRect(b, ground)
        val pad = b.width() * .1f
        val width = (b.width() - 2 * pad).toInt().coerceAtLeast(1)
        titlePaint.textSize = b.width() * .145f
        authorPaint.textSize = b.width() * .072f
        // The author needs room at the foot; a thumbnail too small to read it shows the title alone.
        val showAuthor = surname.isNotEmpty() && authorPaint.textSize >= 7f
        val room = b.height() - 2 * pad - if (showAuthor) authorPaint.textSize * 2.2f else 0f
        val lineHeight = titlePaint.fontSpacing * 1.02f
        val lines = (room / lineHeight).toInt().coerceAtLeast(1)
        val key = 31 * (31 * width + lines) + titlePaint.textSize.toInt()
        val text = layout?.takeIf { laidOutFor == key } ?: StaticLayout.Builder
            .obtain(title, 0, title.length, titlePaint, width)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setLineSpacing(0f, 1.02f)
            .setIncludePad(false)
            .setMaxLines(lines)
            .setEllipsize(TextUtils.TruncateAt.END)
            .build().also { layout = it; laidOutFor = key }
        canvas.save()
        canvas.translate(b.left + pad, b.top + pad)
        text.draw(canvas)
        canvas.restore()
        if (showAuthor) {
            val shown = TextUtils.ellipsize(surname, authorPaint, width.toFloat(), TextUtils.TruncateAt.END)
            canvas.drawText(shown, 0, shown.length, b.left + pad, b.bottom - pad - authorPaint.descent(), authorPaint)
        }
    }

    override fun setAlpha(alpha: Int) {
        ground.alpha = alpha; titlePaint.alpha = alpha; authorPaint.alpha = alpha * 0xcc / 0xff
        invalidateSelf()
    }
    override fun setColorFilter(colorFilter: ColorFilter?) {
        ground.colorFilter = colorFilter; titlePaint.colorFilter = colorFilter; authorPaint.colorFilter = colorFilter
        invalidateSelf()
    }
    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.OPAQUE

    /** A cover ground and the type set on it. */
    data class Tone(val ground: Int, val ink: Int)

    companion object {
        /** The boards' cover tones: navy, oxblood, sand, near-black and bottle green. */
        val TONES = listOf(
            Tone(0xff33405a.toInt(), 0xfff3ead8.toInt()),
            Tone(0xff7a2128.toInt(), 0xfff4dcaa.toInt()),
            Tone(0xffc9b597.toInt(), 0xff2a241e.toInt()),
            Tone(0xff221d1a.toInt(), 0xffe5b64c.toInt()),
            Tone(0xff2f4a3f.toInt(), 0xffeee5cf.toInt()),
        )
        /** The same title always gets the same tone, so a book keeps its look between screens. */
        fun toneFor(title: String): Tone {
            var h = 0
            for (c in title.trim().lowercase()) h = 31 * h + c.code
            return TONES[Math.floorMod(h, TONES.size)]
        }
        fun surnameOf(author: String): String {
            val first = author.split(';', '&', '/').firstOrNull()?.trim().orEmpty()
            // "Rowling, J.K." names the surname first; otherwise it is the last word.
            val name = if (',' in first) first.substringBefore(',') else first.split(Regex("\\s+")).lastOrNull().orEmpty()
            return name.trim().uppercase()
        }
    }
}
