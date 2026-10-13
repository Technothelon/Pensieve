package com.bookshelf.reader

import android.content.Context
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.LinearLayout

/** The same padded, keyboard-friendly form for creating and renaming shelves. */
object ShelfNameDialog {
    fun show(context: Context, initial: String? = null, save: (String) -> Unit) {
        val dialog = LibraryDialog(context, if (initial == null) "New shelf" else "Rename shelf", "Give your collection a name.")
        dialog.body.addView(dialog.label("Shelf name", 12f, LibraryDialog.muted),
            LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dialog.dp(8) })
        val input = EditText(context).apply {
            id = R.id.shelf_name; hint = "e.g. Favorite novels"
            setSingleLine(); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
            imeOptions = EditorInfo.IME_ACTION_DONE
            dialog.styleInput(this)
            setText(initial ?: ""); setSelection(text.length)
        }
        dialog.body.addView(input, LinearLayout.LayoutParams(-1, -2))
        fun commit() {
            val name = input.text.toString().trim()
            if (name.isNotEmpty()) { save(name); dialog.dismiss() }
        }
        val submit = dialog.buttons(if (initial == null) "Create shelf" else "Save name") { commit() }.apply { id = R.id.save_shelf }
        fun validate() { submit.isEnabled = input.text.toString().isNotBlank(); submit.alpha = if (submit.isEnabled) 1f else .4f }
        input.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { validate() }
            override fun afterTextChanged(s: Editable?) {}
        })
        input.setOnEditorActionListener { _, action, _ -> if (action == EditorInfo.IME_ACTION_DONE) { commit(); true } else false }
        validate()
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        dialog.show()
        input.requestFocus()
        input.post { (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(input, InputMethodManager.SHOW_IMPLICIT) }
    }
}
