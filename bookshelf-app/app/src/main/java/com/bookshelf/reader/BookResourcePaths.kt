package com.bookshelf.reader

import java.io.File
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

/** The only URI-to-filesystem boundary for reader resources. Inputs must still
 * be percent-encoded (request encodedPath or a manifest href's path component).
 * Filesystem paths returned here must never be decoded again. */
internal object BookResourcePaths {
    fun resolve(root: File, base: File, encodedPath: String): File? = try {
        // URLDecoder otherwise treats '+' as a form-encoded space. In a URI
        // path it is a literal character; protect it before decoding once.
        val decoded = URLDecoder.decode(encodedPath.replace("+", "%2B"), StandardCharsets.UTF_8.name())
        if ('\u0000' in decoded) null else {
            val file = File(base, decoded).canonicalFile
            file.takeIf { it.path.startsWith(root.canonicalPath + File.separator) }
        }
    } catch (_: Exception) {
        null
    }
}
