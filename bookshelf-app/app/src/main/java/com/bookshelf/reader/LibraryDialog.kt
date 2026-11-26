package com.bookshelf.reader

import android.app.Dialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

/** Library menus and forms share one surface, sizing policy and accessible rows. */
class LibraryDialog(context: Context, title: String, subtitle: String? = null) : Dialog(context) {
    companion object {
        val ink = Color.rgb(20, 21, 29)
        val paper = Color.rgb(248, 241, 232)
        val muted = Color.rgb(169, 172, 195)
        val teal = Color.rgb(147, 213, 213)
        val coral = Color.rgb(255, 148, 120)
        private val surface = 0xff242637.toInt()

        fun confirm(context: Context, title: String, message: String, action: String,
                    destructive: Boolean = false, commit: () -> Unit): LibraryDialog {
            return LibraryDialog(context, title).apply {
                body.addView(label(message, 16f, paper).apply { setLineSpacing(dp(4).toFloat(), 1f) })
                buttons(action, destructive = destructive) { commit(); dismiss() }
                show()
            }
        }
    }

    fun dp(n: Int) = (n * context.resources.displayMetrics.density + .5f).toInt()
    fun shape(color: Int, radius: Int = 16, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        border?.let { setStroke(dp(1), it) }
    }
    fun label(value: String, size: Float = 14f, color: Int = paper) = TextView(context).apply {
        text = value; textSize = size; setTextColor(color)
    }
    private fun ripple(color: Int, radius: Int = 16) = RippleDrawable(
        ColorStateList.valueOf(0x24ffffff), shape(color, radius), shape(Color.WHITE, radius))
    val body = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    private val inputs = mutableListOf<EditText>()
    private var actionBar: LinearLayout? = null
    private var close: View? = null
    private val root: LinearLayout
    private val owner = context as? LifecycleOwner
    private val lifecycleObserver = object : DefaultLifecycleObserver {
        override fun onDestroy(owner: LifecycleOwner) { dismiss() }
    }

    init {
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        root = object : LinearLayout(context) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                val limit = (resources.displayMetrics.heightPixels - dp(64)).coerceAtLeast(dp(160))
                val available = if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.UNSPECIFIED) limit
                    else minOf(limit, MeasureSpec.getSize(heightMeasureSpec))
                // A landscape keyboard can leave little more than 100 dp.
                // Reduce chrome spacing so both a field and the 48 dp actions fit.
                val compact = available < dp(240)
                setPadding(dp(20), dp(if (compact) 2 else 20), dp(20), dp(if (compact) 2 else 20))
                actionBar?.let { (it.layoutParams as LayoutParams).topMargin = dp(if (compact) 0 else 20) }
                for (input in inputs) {
                    val height = dp(if (compact) 48 else 56)
                    val padding = dp(if (compact) 8 else 12)
                    if (input.minHeight != height) input.minHeight = height
                    if (input.paddingTop != padding) input.setPadding(dp(16), padding, dp(16), padding)
                }
                super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(available, MeasureSpec.AT_MOST))
            }
        }.apply {
            orientation = LinearLayout.VERTICAL
            background = shape(surface, 28, 0xff414458.toInt()); clipToOutline = true
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }
        val header = LinearLayout(context).apply { gravity = Gravity.TOP }
        val titles = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        titles.addView(label(title, 24f).apply {
            typeface = Typeface.create("serif", Typeface.NORMAL)
            maxLines = 3; ellipsize = TextUtils.TruncateAt.END
            androidx.core.view.ViewCompat.setAccessibilityHeading(this, true)
        })
        if (!subtitle.isNullOrBlank()) titles.addView(label(subtitle, 13f, muted).apply {
            maxLines = 2; ellipsize = TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
        header.addView(titles, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(8) })
        header.addView(ImageView(context).apply {
            setImageResource(R.drawable.ic_close); imageTintList = ColorStateList.valueOf(muted)
            setPadding(dp(13), dp(13), dp(13), dp(13)); contentDescription = "Close"
            background = ripple(0xff303246.toInt(), 24); isFocusable = true
            setOnClickListener { dismiss() }
            close = this
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
        // The heading scrolls with the form: an IME or large system font must
        // never consume all the space reserved for the input. Actions stay visible.
        val content = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        content.addView(header, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(20) })
        content.addView(body)
        root.addView(ScrollView(context).apply {
            isFillViewport = false; isVerticalScrollBarEnabled = true
            addView(content)
        }, LinearLayout.LayoutParams(-1, -2, 1f))
        setContentView(root)
        window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            attributes = attributes.apply { dimAmount = .65f }
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)
        }
    }

    override fun show() {
        owner?.lifecycle?.addObserver(lifecycleObserver)
        super.show()
        window?.setLayout(minOf(context.resources.displayMetrics.widthPixels - dp(32), dp(440)), -2)
    }

    override fun dismiss() {
        owner?.lifecycle?.removeObserver(lifecycleObserver)
        super.dismiss()
    }

    /** A dialog that can't be cancelled (a wait message) shows no close button. */
    override fun setCancelable(flag: Boolean) {
        super.setCancelable(flag)
        close?.visibility = if (flag) View.VISIBLE else View.GONE
    }

    fun section(title: String) {
        body.addView(label(title.uppercase(), 11f, muted).apply { letterSpacing = .12f; androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) },
            LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18); bottomMargin = dp(8); marginStart = dp(12) })
    }

    fun divider() {
        body.addView(View(context).apply { setBackgroundColor(0xff414458.toInt()) },
            LinearLayout.LayoutParams(-1, dp(1)).apply { topMargin = dp(12); bottomMargin = dp(12) })
    }

    fun action(title: String, icon: Int = R.drawable.ic_arrow, checked: Boolean? = null,
               destructive: Boolean = false, swatch: Int? = null, commit: () -> Unit) {
        val accent = if (destructive) coral else teal
        val row = object : LinearLayout(context) {
            override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(info)
                info.className = if (checked == null) "android.widget.Button" else "android.widget.CheckBox"
                if (checked != null) { info.isCheckable = true; info.isChecked = checked }
            }
        }.apply {
            gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(60)
            setPadding(dp(10), dp(8), dp(10), dp(8)); isFocusable = true
            contentDescription = title; isSelected = checked == true
            background = ripple(if (checked == true) 0xff263d43.toInt() else Color.TRANSPARENT)
            setOnClickListener { dismiss(); commit() }
        }
        row.addView(ImageView(context).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            background = shape(if (swatch == null) 0xff303246.toInt() else swatch, 12)
            if (swatch == null) {
                setImageResource(icon); imageTintList = ColorStateList.valueOf(accent)
                setPadding(dp(9), dp(9), dp(9), dp(9))
            }
        }, LinearLayout.LayoutParams(dp(40), dp(40)).apply { marginEnd = dp(14) })
        row.addView(label(title, 16f, if (destructive) coral else paper).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(0, -2, 1f))
        if (checked != null) row.addView(ImageView(context).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (checked) { setImageResource(R.drawable.ic_check); imageTintList = ColorStateList.valueOf(teal) }
            else { background = shape(Color.TRANSPARENT, 12, 0xff666a80.toInt()); setPadding(dp(4), dp(4), dp(4), dp(4)) }
        }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginStart = dp(12) })
        body.addView(row, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(4) })
    }

    fun styleInput(input: EditText) {
        inputs.add(input)
        input.setTextColor(paper); input.setHintTextColor(muted); input.textSize = 16f
        input.background = shape(ink, 14, 0xff53566d.toInt())
        input.setPadding(dp(16), dp(12), dp(16), dp(12)); input.minHeight = dp(56)
        input.imeOptions = input.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
    }

    /** `cancel = false` for a message with only an OK. */
    fun buttons(primary: String, destructive: Boolean = false, cancel: Boolean = true, commit: () -> Unit): TextView {
        val actions = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        fun button(title: String, fill: Int, color: Int) = label(title, 14f, color).apply {
            gravity = Gravity.CENTER; minHeight = dp(48); setPadding(dp(12), dp(10), dp(12), dp(10))
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            isFocusable = true; background = ripple(fill, 24)
            accessibilityDelegate = object : View.AccessibilityDelegate() {
                override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                    super.onInitializeAccessibilityNodeInfo(host, info); info.className = "android.widget.Button"
                }
            }
        }
        val submit = button(primary, if (destructive) coral else teal, ink).apply { setOnClickListener { commit() } }
        if (cancel) actions.addView(button("Cancel", 0xff343749.toInt(), paper).apply { setOnClickListener { dismiss() } },
            LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(10) })
        actions.addView(submit, LinearLayout.LayoutParams(0, -2, 1.2f))
        root.addView(actions, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(20) })
        actionBar = actions
        return submit
    }
}
