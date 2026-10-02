package com.bookshelf.reader

import android.content.Context

/** Global defaults. Explicit per-book choices remain in the reader's own store. */
class AppSettings(context: Context) {
    private val prefs = context.getSharedPreferences("app_settings", Context.MODE_PRIVATE)
    var originalReader: Boolean
        get() = prefs.getBoolean("original_reader", false)
        set(value) { prefs.edit().putBoolean("original_reader", value).apply() }
    var defaultMargin: Float
        get() = prefs.getFloat("default_margin", 5f).coerceIn(0f, 10f)
        set(value) { prefs.edit().putFloat("default_margin", value.coerceIn(0f, 10f)).apply() }
}
