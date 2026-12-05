package com.bookshelf.reader

/**
 * The reader's last real tap, as Android delivered it to the WebView.
 *
 * Book scripts run in the same page as the reader and can call the JavaScript
 * bridge directly, so a bridge call alone proves nothing about the reader. A
 * call that sends text out of the app (Search, Ask Claude) is honoured only
 * within [windowMs] of a tap or key press that Android saw, and once per tap.
 * This is the same rule as external links, which open only with a gesture.
 */
internal class UserTap(private val windowMs: Long = 1000) {
    private var lastAt: Long? = null

    /** Android delivered a finger lift or a key release at [at] (uptime milliseconds). */
    @Synchronized fun tapped(at: Long) { lastAt = at }

    /** True if a tap came within the window before [now]. Uses the tap up either way. */
    @Synchronized fun take(now: Long): Boolean {
        val at = lastAt ?: return false
        lastAt = null
        return now >= at && now - at <= windowMs
    }
}
