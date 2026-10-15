package com.bookshelf.reader

/** The only origin served locally by the application. */
internal object LocalOnlyWeb {
    fun isLocal(scheme: String?, host: String?): Boolean =
        scheme.equals("https", ignoreCase = true) &&
            host.equals("appassets.androidplatform.net", ignoreCase = true)

    fun shouldOpenExternally(scheme: String?, host: String?, hasGesture: Boolean): Boolean =
        hasGesture && !isLocal(scheme, host) &&
            (scheme.equals("http", ignoreCase = true) ||
                scheme.equals("https", ignoreCase = true) ||
                scheme.equals("mailto", ignoreCase = true))

    fun blocked(): android.webkit.WebResourceResponse = android.webkit.WebResourceResponse(
        "text/plain", "utf-8", 403, "Blocked", emptyMap(),
        java.io.ByteArrayInputStream(ByteArray(0))
    )
}
