package com.bookshelf.reader

import java.net.URI
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

@RunWith(Parameterized::class)
class LocalOnlyWebTest(
    private val description: String,
    private val scheme: String?,
    private val host: String?,
    private val expected: Boolean
) {
    @Test fun acceptsOnlyTheExactLocalHttpsOrigin() {
        assertEquals(description, expected, LocalOnlyWeb.isLocal(scheme, host))
    }

    companion object {
        @JvmStatic @Parameterized.Parameters(name = "{0}")
        fun cases(): Collection<Array<Any?>> {
            val local = "appassets.androidplatform.net"
            val cases = mutableListOf<Array<Any?>>(
                arrayOf("local HTTPS", "https", local, true),
                arrayOf("uppercase local origin", "HTTPS", local.uppercase(), true),
                arrayOf("mixed case local origin", "hTtPs", "AppAssets.AndroidPlatform.Net", true),
                arrayOf("HTTP is refused", "http", local, false),
                arrayOf("external HTTPS is refused", "https", "example.com", false),
                arrayOf("host suffix cannot impersonate local", "https", "$local.evil.com", false),
                arrayOf("missing scheme", null, local, false),
                arrayOf("missing host", "https", null, false),
                arrayOf("both fields missing", null, null, false),
                arrayOf("empty scheme", "", local, false),
                arrayOf("empty host", "https", "", false),
                arrayOf("scheme whitespace is not accepted", " https", local, false),
                arrayOf("host whitespace is not accepted", "https", "$local ", false),
                arrayOf("trailing-dot alias is not accepted", "https", "$local.", false)
            )
            for (url in listOf("https://evil.com/$local", "https://evil.com/?target=https://$local/")) {
                val uri = URI(url)
                cases.add(arrayOf("path/query cannot impersonate local: $url", uri.scheme, uri.host, false))
            }
            for (scheme in listOf("data", "blob", "file", "content", "intent", "javascript")) {
                cases.add(arrayOf("$scheme is refused even with local host", scheme, local, false))
            }
            return cases
        }
    }
}
