package com.bookshelf.reader

import android.app.Dialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.ScrollView

/** The same padded, keyboard-friendly form for creating and renaming shelves. */
object ShelfNameDialog {
    fun show(context: Context, initial: String? = null, save: (String) -> Unit) {
        fun dp(n: Int) = (n * context.resources.displayMetrics.density + .5f).toInt()
        val paper = Color.rgb(248, 241, 232)
        val muted = Color.rgb(169, 172, 195)
        val coral = Color.rgb(255, 148, 120)
        fun shape(color: Int, radius: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
        fun text(value: String, size: Float, color: Int) = TextView(context).apply { text = value; textSize = size; setTextColor(color) }
        val dialog = Dialog(context).apply { requestWindowFeature(Window.FEATURE_NO_TITLE) }
        val body = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(20))
            background = shape(0xff242637.toInt(), 28)
        }
        body.addView(text(if (initial == null) "New shelf" else "Rename shelf", 26f, paper).apply {
            typeface = Typeface.create("serif", Typeface.NORMAL)
        })
        body.addView(text("Give your collection a name.", 14f, muted), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6); bottomMargin = dp(24) })
        body.addView(text("Shelf name", 12f, muted), LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        val input = EditText(context).apply {
            id = R.id.shelf_name
            hint = "e.g. Favorite novels"; setHintTextColor(muted); setTextColor(paper); textSize = 16f
            setSingleLine(); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            background = shape(0xff14151d.toInt(), 14).apply { setStroke(dp(1), 0xff53566d.toInt()) }
            setPadding(dp(16), dp(12), dp(16), dp(12))
            setText(initial ?: ""); setSelection(text.length)
        }
        body.addView(input, LinearLayout.LayoutParams(-1, dp(56)))
        val actions = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        fun action(label: String, color: Int, fill: Int) = text(label, 14f, color).apply {
            gravity = Gravity.CENTER; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            background = RippleDrawable(ColorStateList.valueOf(0x24ffffff), shape(fill, 24), shape(Color.WHITE, 24))
            isFocusable = true
        }
        val cancel = action("Cancel", paper, 0xff343749.toInt()).apply { setOnClickListener { dialog.dismiss() } }
        val submit = action(if (initial == null) "Create shelf" else "Save name", 0xff14151d.toInt(), coral).apply { id = R.id.save_shelf }
        fun commit() {
            val name = input.text.toString().trim()
            if (name.isNotEmpty()) { save(name); dialog.dismiss() }
        }
        submit.setOnClickListener { commit() }
        fun validate() { submit.isEnabled = input.text.toString().isNotBlank(); submit.alpha = if (submit.isEnabled) 1f else .4f }
        input.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { validate() }
            override fun afterTextChanged(s: Editable?) {}
        })
        input.setOnEditorActionListener { _, action, _ -> if (action == EditorInfo.IME_ACTION_DONE) { commit(); true } else false }
        validate()
        actions.addView(cancel, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(10) })
        actions.addView(submit, LinearLayout.LayoutParams(0, dp(48), 1.2f))
        body.addView(actions, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(24) })
        dialog.setContentView(ScrollView(context).apply { isFillViewport = false; addView(body) })
        dialog.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            attributes = attributes.apply { dimAmount = .65f }
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        }
        dialog.show()
        dialog.window?.setLayout(minOf(context.resources.displayMetrics.widthPixels - dp(40), dp(440)), -2)
        input.requestFocus()
        input.post { (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(input, InputMethodManager.SHOW_IMPLICIT) }
    }
}
