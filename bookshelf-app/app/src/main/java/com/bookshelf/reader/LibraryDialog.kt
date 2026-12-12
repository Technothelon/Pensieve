package com.bookshelf.reader

import android.app.Dialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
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
        fun confirm(context: Context, title: String, message: String, action: String,
                    destructive: Boolean = false, commit: () -> Unit): LibraryDialog {
            return LibraryDialog(context, title).apply {
                body.addView(label(message, 16f, t.text).apply { setLineSpacing(dp(4).toFloat(), 1f) })
                buttons(action, destructive = destructive) { commit(); dismiss() }
                show()
            }
        }
    }

    /** The app theme, read when the dialog opens. */
    val t = AppTheme.of(context)
    /** Ink and Paper show menus and forms as a bottom sheet, like the reader's Appearance sheet. */
    private val sheet = t.id != AppTheme.CLASSIC
    private val paper = t.id == AppTheme.PAPER
    private var handle: View? = null
    fun dp(n: Int) = (n * context.resources.displayMetrics.density + .5f).toInt()
    fun shape(color: Int, radius: Int = 16, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        border?.let { setStroke(dp(1), it) }
    }
    fun label(value: String, size: Float = 14f, color: Int = t.text) = TextView(context).apply {
        text = value; textSize = size; setTextColor(color); t.ui(context)?.let { typeface = it }
    }
    private fun ripple(color: Int, radius: Int = 16) = RippleDrawable(
        ColorStateList.valueOf(t.ripple), shape(color, radius), shape(Color.WHITE, radius))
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
                if (sheet) {
                    // The handle sits in the top padding; a tight keyboard squeezes it out.
                    handle?.visibility = if (compact) View.GONE else View.VISIBLE
                    setPadding(dp(20), dp(if (compact) 2 else 8), dp(20), dp(if (compact) 2 else 20))
                } else setPadding(dp(20), dp(if (compact) 2 else 20), dp(20), dp(if (compact) 2 else 20))
                actionBar?.let { (it.layoutParams as LayoutParams).topMargin = dp(if (compact) 0 else 20) }
                for (input in inputs) {
                    val height = dp(if (compact) 48 else if (sheet) 48 else 56)
                    val padding = dp(if (compact) 8 else 12)
                    if (input.minHeight != height) input.minHeight = height
                    if (input.paddingTop != padding) input.setPadding(dp(16), padding, dp(16), padding)
                }
                super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(available, MeasureSpec.AT_MOST))
            }
        }.apply {
            orientation = LinearLayout.VERTICAL
            background = if (sheet) GradientDrawable().apply {
                setColor(t.card)
                val r = dp(if (paper) 20 else 22).toFloat()
                cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
                // Paper's sheet is edged with a hairline, as on its Appearance board.
                if (paper) setStroke(dp(1), t.edge)
            } else shape(t.card, 28, t.edge)
            clipToOutline = true
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }
        if (sheet) root.addView(View(context).apply {
            background = shape(t.choiceEdge, 2); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            handle = this
        }, LinearLayout.LayoutParams(dp(36), dp(4)).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(6) })
        val header = LinearLayout(context).apply { gravity = Gravity.TOP }
        val titles = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        titles.addView(label(title, if (!sheet) 24f else if (paper) 22f else 19f).apply {
            typeface = t.title(context)
            maxLines = 3; ellipsize = TextUtils.TruncateAt.END
            androidx.core.view.ViewCompat.setAccessibilityHeading(this, true)
        })
        if (!subtitle.isNullOrBlank()) titles.addView(label(subtitle, 13f, t.sub).apply {
            maxLines = 2; ellipsize = TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
        header.addView(titles, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(8) })
        header.addView(ImageView(context).apply {
            setImageResource(R.drawable.ic_close); imageTintList = ColorStateList.valueOf(if (sheet) t.text else t.sub)
            setPadding(dp(13), dp(13), dp(13), dp(13)); contentDescription = "Close"
            // The boards' close is a bare icon.
            background = ripple(if (sheet) Color.TRANSPARENT else t.tile, 24); isFocusable = true
            setOnClickListener { dismiss() }
            close = this
        }, LinearLayout.LayoutParams(dp(48), dp(48)).apply {
            // On a sheet the bare icon sits on the title's line, at the content's edge.
            if (sheet) { topMargin = -dp(if (paper) 9 else 11); marginEnd = -dp(12) }
        })
        // The heading scrolls with the form: an IME or large system font must
        // never consume all the space reserved for the input. Actions stay visible.
        val content = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        content.addView(header, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(if (sheet) 12 else 20) })
        content.addView(body)
        root.addView(ScrollView(context).apply {
            isFillViewport = false; isVerticalScrollBarEnabled = true
            addView(content)
        }, LinearLayout.LayoutParams(-1, -2, 1f))
        setContentView(root)
        window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            attributes = attributes.apply {
                dimAmount = if (!sheet) .65f else if (paper) .28f else .5f
                if (sheet) { gravity = Gravity.BOTTOM; windowAnimations = android.R.style.Animation_InputMethod }
            }
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)
        }
    }

    override fun show() {
        owner?.lifecycle?.addObserver(lifecycleObserver)
        super.show()
        // A sheet spans the phone's width, up to the width of the reader's sheet on a tablet.
        window?.setLayout(if (sheet) minOf(context.resources.displayMetrics.widthPixels, dp(560))
            else minOf(context.resources.displayMetrics.widthPixels - dp(32), dp(440)), -2)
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
        // Paper's spaced capitals; Ink's plain quiet label.
        val heading = if (sheet && !paper) label(title, 13f, t.sub) else label(title.uppercase(), 11f, t.sub).apply {
            letterSpacing = if (paper) .127f else .12f; if (paper) typeface = t.strong(context)
        }
        body.addView(heading.apply { androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) },
            LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18); bottomMargin = dp(8); marginStart = dp(if (sheet) 0 else 12) })
    }

    /** A form field's label: Paper's spaced capitals, else small quiet text. */
    fun fieldLabel(value: String): TextView = if (paper) label(value.uppercase(), 11f, t.sub).apply {
        letterSpacing = .127f; typeface = t.strong(context)
    } else label(value, 12f, t.sub)

    fun divider() {
        body.addView(View(context).apply { setBackgroundColor(if (sheet) t.hairline else t.edge) },
            LinearLayout.LayoutParams(-1, dp(1)).apply { topMargin = dp(if (sheet) 8 else 12); bottomMargin = dp(if (sheet) 8 else 12) })
    }

    fun action(title: String, icon: Int = R.drawable.ic_arrow, checked: Boolean? = null,
               destructive: Boolean = false, swatch: Int? = null, commit: () -> Unit) {
        val accent = if (destructive) t.danger else t.link
        val row = object : LinearLayout(context) {
            override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(info)
                info.className = if (checked == null) "android.widget.Button" else "android.widget.CheckBox"
                if (checked != null) { info.isCheckable = true; info.isChecked = checked }
            }
        }.apply {
            gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(if (sheet) 52 else 60)
            if (sheet) setPadding(0, dp(6), dp(4), dp(6)) else setPadding(dp(10), dp(8), dp(10), dp(8))
            isFocusable = true
            contentDescription = title; isSelected = checked == true
            // The boards mark a ticked row with the tick alone, not a fill.
            background = if (sheet) ripple(Color.TRANSPARENT, 10) else ripple(if (checked == true) t.picked else Color.TRANSPARENT)
            setOnClickListener { dismiss(); commit() }
        }
        row.addView(ImageView(context).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (sheet) {
                // A bare icon in the row's colour, or the colour itself as a round swatch.
                if (swatch == null) { setImageResource(icon); imageTintList = ColorStateList.valueOf(if (destructive) t.danger else t.quiet); setPadding(dp(2), dp(2), dp(2), dp(2)) }
                else { background = shape(swatch, 12); setPadding(0, 0, 0, 0) }
            } else {
                background = shape(if (swatch == null) t.tile else swatch, 12)
                if (swatch == null) {
                    setImageResource(icon); imageTintList = ColorStateList.valueOf(accent)
                    setPadding(dp(9), dp(9), dp(9), dp(9))
                }
            }
        }, if (sheet) LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginEnd = dp(16) }
            else LinearLayout.LayoutParams(dp(40), dp(40)).apply { marginEnd = dp(14) })
        row.addView(label(title, if (sheet) 15f else 16f, if (destructive) t.danger else t.text).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(0, -2, 1f))
        if (checked != null) row.addView(ImageView(context).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (checked) { setImageResource(R.drawable.ic_check); imageTintList = ColorStateList.valueOf(t.link) }
            else { background = shape(Color.TRANSPARENT, 12, t.ring); setPadding(dp(4), dp(4), dp(4), dp(4)) }
        }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginStart = dp(12) })
        body.addView(row, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(if (sheet) 0 else 4) })
    }

    fun styleInput(input: EditText) {
        inputs.add(input)
        input.setTextColor(t.text); input.setHintTextColor(t.sub); input.textSize = 16f
        t.ui(context)?.let { input.typeface = it }
        // Ink: a quiet filled field; Paper: an outlined one, as the boards' controls.
        input.background = if (!sheet) shape(t.ground, 14, t.field) else if (paper) shape(t.ground, 10, t.field) else shape(t.control, 10)
        input.setPadding(dp(16), dp(12), dp(16), dp(12)); input.minHeight = dp(56)
        input.imeOptions = input.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
    }

    /** `cancel = false` for a message with only an OK. */
    fun buttons(primary: String, destructive: Boolean = false, cancel: Boolean = true, cancelLabel: String = "Cancel", commit: () -> Unit): TextView {
        val actions = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        fun button(title: String, fill: Int, color: Int) = label(title, 14f, color).apply {
            gravity = Gravity.CENTER; minHeight = dp(48); setPadding(dp(12), dp(10), dp(12), dp(10))
            typeface = t.strong(context)
            // Ink's buttons are 12 dp rounded like its Resume button; Paper's are pills, Cancel outlined.
            isFocusable = true
            background = if (sheet && !paper) ripple(fill, 12)
                else if (paper && fill == t.control) RippleDrawable(ColorStateList.valueOf(t.ripple), shape(t.ground, 24, t.choiceEdge), shape(Color.WHITE, 24))
                else ripple(fill, 24)
            accessibilityDelegate = object : View.AccessibilityDelegate() {
                override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                    super.onInitializeAccessibilityNodeInfo(host, info); info.className = "android.widget.Button"
                }
            }
        }
        val submit = button(primary, if (destructive) t.danger else t.link, if (destructive) t.onAccent else t.onLink).apply { setOnClickListener { commit() } }
        if (cancel) actions.addView(button(cancelLabel, t.control, t.text).apply { setOnClickListener { dismiss() } },
            LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(10) })
        actions.addView(submit, LinearLayout.LayoutParams(0, -2, 1.2f))
        root.addView(actions, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(20) })
        actionBar = actions
        return submit
    }
}
