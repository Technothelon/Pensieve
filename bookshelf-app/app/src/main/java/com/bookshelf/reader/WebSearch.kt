package com.bookshelf.reader

import java.net.URLEncoder

/** The Google search that the selection bar's Search button opens in the browser. */
object WebSearch {
    fun googleUrl(text: String): String =
        "https://www.google.com/search?q=" + URLEncoder.encode(text.trim(), "UTF-8")
}
