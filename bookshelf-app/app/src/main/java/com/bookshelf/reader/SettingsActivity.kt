package com.bookshelf.reader

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

/** App defaults, separate from each book's Appearance preferences. */
class SettingsActivity : AppCompatActivity() {
    private val ink = Color.rgb(20, 21, 29)
    private val paper = Color.rgb(248, 241, 232)
    private val muted = Color.rgb(169, 172, 195)
    private val teal = Color.rgb(147, 213, 213)
    private lateinit var settings: AppSettings
    private val choices = mutableMapOf<Boolean, LinearLayout>()
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun shape(color: Int, radius: Int = 22, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        if (border != null) setStroke(dp(1), border)
    }
    private fun text(label: String, size: Float = 14f, color: Int = paper) = TextView(this).apply {
        text = label; textSize = size; setTextColor(color)
    }
    private fun lp(height: Int = -2, gap: Int = 0) = LinearLayout.LayoutParams(-1, height).apply { bottomMargin = dp(gap) }
    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(20))
        background = shape(0xff242637.toInt())
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        settings = AppSettings(this)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(ink) }
        val header = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; setPadding(dp(10), dp(8), dp(20), dp(12)) }
        val back = ImageView(this).apply {
            setImageResource(R.drawable.ic_arrow); rotation = 180f
            imageTintList = ColorStateList.valueOf(paper); setPadding(dp(12), dp(12), dp(12), dp(12))
            contentDescription = "Back"; isFocusable = true
            background = RippleDrawable(ColorStateList.valueOf(0x24ffffff), shape(ink), shape(Color.WHITE))
            setOnClickListener { finish() }
        }
        header.addView(back, LinearLayout.LayoutParams(dp(48), dp(48)))
        header.addView(text("Settings", 28f), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(8) })
        root.addView(header)
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(4), dp(18), dp(24)) }
        val scroll = ScrollView(this).apply { isFillViewport = true; addView(body); isVerticalScrollBarEnabled = false }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(root)
        val reader = card()
        reader.addView(text("Reader interface", 21f).apply { typeface = Typeface.create("serif", Typeface.NORMAL) }, lp(gap = 8))
        reader.addView(text("Choose the toolbars and menus inside your books.", color = muted), lp(gap = 18))
        reader.addView(readerChoice(false, "Blue & mint", "Current", 0xff1c3254.toInt(), 0xff2ee59d.toInt()), lp(gap = 12))
        reader.addView(readerChoice(true, "White & green", "Original", Color.WHITE, 0xff356451.toInt()))
        reader.addView(text("Paper, Sepia and Night reading modes stay available in Appearance.", 12f, muted), lp().apply { topMargin = dp(16) })
        body.addView(reader, lp(gap = 18))
        updateChoices()
        val margin = card()
        margin.addView(text("Default reading margin", 21f).apply { typeface = Typeface.create("serif", Typeface.NORMAL) }, lp(gap = 8))
        margin.addView(text("Used when a book has no saved margin choice. A margin you set in that book’s Appearance menu takes priority.", color = muted), lp(gap = 20))
        val value = text("", 30f, teal).apply { id = R.id.default_margin_value; gravity = Gravity.CENTER }
        fun label(n: Float) { value.text = String.format(Locale.getDefault(), if (n % 1f == 0f) "%.0f%% per side" else "%.1f%% per side", n) }
        label(settings.defaultMargin)
        margin.addView(value, lp(gap = 12))
        val slider = SeekBar(this).apply {
            id = R.id.default_margin; max = 20; progress = (settings.defaultMargin * 2).toInt()
            progressTintList = ColorStateList.valueOf(teal); thumbTintList = ColorStateList.valueOf(teal)
            progressBackgroundTintList = ColorStateList.valueOf(0xff53566d.toInt())
            contentDescription = "Default reading margin"
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    val n = progress / 2f
                    label(n)
                    if (fromUser) settings.defaultMargin = n
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        margin.addView(slider, lp(dp(48)))
        val ends = LinearLayout(this)
        ends.addView(text("0%", 12f, muted), LinearLayout.LayoutParams(0, -2, 1f))
        ends.addView(text("10%", 12f, muted).apply { gravity = Gravity.END }, LinearLayout.LayoutParams(0, -2, 1f))
        margin.addView(ends, lp(gap = 20))
        margin.addView(text("Reset to 5%", 14f, teal).apply {
            gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
            background = RippleDrawable(ColorStateList.valueOf(0x24ffffff), shape(0xff343749.toInt()), shape(Color.WHITE))
            setOnClickListener { settings.defaultMargin = 5f; slider.progress = 10; label(5f) }
        })
        body.addView(margin)
    }
    private fun readerChoice(original: Boolean, title: String, subtitle: String, bar: Int, accent: Int): LinearLayout {
        val option = LinearLayout(this).apply {
            id = if (original) R.id.reader_original else R.id.reader_current
            gravity = Gravity.CENTER_VERTICAL; setPadding(dp(14), dp(14), dp(14), dp(14))
            isFocusable = true; contentDescription = "$title, $subtitle reader interface"
            setOnClickListener { settings.originalReader = original; updateChoices() }
        }
        val preview = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; background = shape(Color.WHITE, 9); clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        preview.addView(View(this).apply { setBackgroundColor(bar) }, LinearLayout.LayoutParams(-1, dp(12)))
        val lines = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(8), dp(7), dp(8), dp(7)) }
        repeat(3) { lines.addView(View(this).apply { setBackgroundColor(0xffc7cdca.toInt()) }, LinearLayout.LayoutParams(-1, dp(2)).apply { bottomMargin = dp(4) }) }
        preview.addView(lines, LinearLayout.LayoutParams(-1, 0, 1f))
        preview.addView(View(this).apply { setBackgroundColor(accent) }, LinearLayout.LayoutParams(-1, dp(4)))
        option.addView(preview, LinearLayout.LayoutParams(dp(48), dp(62)).apply { marginEnd = dp(14) })
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        labels.addView(text(title, 16f)); labels.addView(text(subtitle, 12f, muted), lp().apply { topMargin = dp(4) })
        option.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        option.addView(text("", 20f, teal).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(dp(28), dp(40)))
        choices[original] = option
        return option
    }
    private fun updateChoices() {
        for ((original, view) in choices) {
            val selected = original == settings.originalReader
            view.isSelected = selected
            view.background = RippleDrawable(ColorStateList.valueOf(0x24ffffff), shape(ink, 16, if (selected) teal else 0xff45485d.toInt()), shape(Color.WHITE, 16))
            (view.getChildAt(2) as TextView).text = if (selected) "✓" else "○"
        }
    }
}
