package com.bookshelf.reader

import android.content.Context

/** Global defaults. Explicit per-book choices remain in the reader's own store. */
class AppSettings(context: Context) {
    companion object { private val paletteLock = Any() }
    private val prefs = context.getSharedPreferences("app_settings", Context.MODE_PRIVATE)
    var originalReader: Boolean
        get() = prefs.getBoolean("original_reader", false)
        set(value) { prefs.edit().putBoolean("original_reader", value).apply() }
    var defaultMargin: Float
        get() = prefs.getFloat("default_margin", 5f).coerceIn(0f, 10f)
        set(value) { prefs.edit().putFloat("default_margin", value.coerceIn(0f, 10f)).apply() }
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
