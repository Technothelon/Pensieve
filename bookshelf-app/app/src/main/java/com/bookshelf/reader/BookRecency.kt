package com.bookshelf.reader

import android.content.Context

/** Keep browsing/reading history out of EPUB metadata and reader checkpoint files. */
class BookRecency(context: Context) {
    private val prefs = context.getSharedPreferences("book_recency", Context.MODE_PRIVATE)
    fun opened(id: String, time: Long = System.currentTimeMillis()) { prefs.edit().putLong(id, time).apply() }
    fun time(id: String): Long = prefs.getLong(id, 0L)
    fun remove(id: String) { prefs.edit().remove(id).apply() }
}
