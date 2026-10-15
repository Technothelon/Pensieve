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

@RunWith(Parameterized::class)
class LocalOnlyWebExternalLinksTest(
    private val description: String,
    private val scheme: String?,
    private val host: String?,
    private val hasGesture: Boolean,
    private val expected: Boolean
) {
    @Test fun opensOnlySupportedNonlocalSchemesWithAGesture() {
        assertEquals(description, expected, LocalOnlyWeb.shouldOpenExternally(scheme, host, hasGesture))
    }

    companion object {
        @JvmStatic @Parameterized.Parameters(name = "{0}")
        fun cases(): Collection<Array<Any?>> {
            val cases = mutableListOf<Array<Any?>>(
                arrayOf("HTTP tap", "http", "example.com", true, true),
                arrayOf("HTTPS tap", "https", "example.com", true, true),
                arrayOf("mailto tap without a host", "mailto", null, true, true),
                arrayOf("uppercase HTTPS tap", "HTTPS", "example.com", true, true),
                arrayOf("mixed-case mailto tap", "MaIlTo", null, true, true),
                arrayOf("local tap stays internal", "https", "appassets.androidplatform.net", true, false),
                arrayOf("mixed-case local tap stays internal", "HTTPS", "AppAssets.AndroidPlatform.Net", true, false),
                arrayOf("missing scheme", null, null, true, false)
            )
            for (scheme in listOf("http", "https", "mailto")) {
                cases.add(arrayOf("$scheme without a gesture", scheme, "example.com", false, false))
            }
            for (scheme in listOf("javascript", "intent", "file", "content", "data", "blob", "tel", "ftp")) {
                cases.add(arrayOf("$scheme remains blocked even with a gesture", scheme, "example.com", true, false))
            }
            return cases
        }
    }
}
