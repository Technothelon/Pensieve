package com.bookshelf.reader

import android.content.Context

/** Global defaults. Explicit per-book choices remain in the reader's own store. */
class AppSettings(context: Context) {
    companion object {
        private val paletteLock = Any()
        /** The reader's Text size steps: 80% to 250% in 10% steps. */
        fun textSize(percent: Int): Int = (percent.coerceIn(80, 250) + 5) / 10 * 10
    }
    private val prefs = context.getSharedPreferences("app_settings", Context.MODE_PRIVATE)
    /** Classic, Ink or Paper; an unknown value reads as Classic. */
    var theme: String
        get() = AppTheme.byId(prefs.getString("app_theme", null)).id
        set(value) { prefs.edit().putString("app_theme", AppTheme.byId(value).id).apply() }
    var originalReader: Boolean
        get() = prefs.getBoolean("original_reader", false)
        set(value) { prefs.edit().putBoolean("original_reader", value).apply() }
    var defaultMargin: Float
        get() = prefs.getFloat("default_margin", 5f).coerceIn(0f, 10f)
        set(value) { prefs.edit().putFloat("default_margin", value.coerceIn(0f, 10f)).apply() }
    /** Text size in percent for books with no saved size of their own. */
    var defaultTextSize: Int
        get() = textSize(prefs.getInt("default_text_size", 100))
        set(value) { prefs.edit().putInt("default_text_size", textSize(value)).apply() }
    /** Whether the downloads have been offered, once, on the first launch (MainActivity). */
    var downloadsOffered: Boolean
        get() = prefs.getBoolean("downloads_offered", false)
        set(value) { prefs.edit().putBoolean("downloads_offered", value).apply() }
    var annotationPalette: String
        get() = prefs.getString("annotation_palette", null)?.let {
            try { AnnotationPalette.validated(it).toString() } catch (_: Exception) { null }
        } ?: AnnotationPalette.defaults().toString()
        set(value) {
            val checked = AnnotationPalette.validated(value).toString()
            synchronized(paletteLock) {
                check(prefs.edit().putString("annotation_palette", checked).commit()) { "Could not save colours" }
            }
        }
    fun appendImportedColours(proposed: String) = synchronized(paletteLock) {
        annotationPalette = AnnotationPalette.appendImportedColours(annotationPalette,proposed)
    }
}
