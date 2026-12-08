package com.github.artem123456789.postmanplugin.ui.web

import org.cef.callback.CefCallback
import org.cef.handler.CefResourceHandlerAdapter
import org.cef.misc.IntRef
import org.cef.misc.StringRef
import org.cef.network.CefRequest
import org.cef.network.CefResponse
import java.net.URI

/**
 * Serves one web UI file from the plugin's classpath (`/web/...`, built from `webui/` by Gradle).
 * JCEF cannot load `jar:` URLs, so the page is loaded from [WebResources.ORIGIN] and every
 * request to that origin is answered here.
 */
class WebResourceHandler : CefResourceHandlerAdapter() {

    private var data = ByteArray(0)
    private var offset = 0
    private var status = 404
    private var mimeType = "text/plain"

    override fun processRequest(request: CefRequest, callback: CefCallback): Boolean {
        val path = WebResources.resourcePath(request.url)
        val bytes = path?.let { WebResources.load(it) }
        if (bytes != null) {
            data = bytes
            status = 200
            mimeType = WebResources.mimeType(path)
        } else {
            data = "Not found".toByteArray()
            status = 404
            mimeType = "text/plain"
        }
        offset = 0
        callback.Continue()
        return true
    }

    override fun getResponseHeaders(response: CefResponse, responseLength: IntRef, redirectUrl: StringRef?) {
        response.status = status
        response.mimeType = mimeType
        if (mimeType.startsWith("text/") || mimeType == "application/javascript" || mimeType == "application/json") {
            response.setHeaderByName("Content-Type", "$mimeType; charset=utf-8", true)
        }
        response.setHeaderByName("Cache-Control", "no-store", true)
        responseLength.set(data.size)
    }

    override fun readResponse(dataOut: ByteArray, bytesToRead: Int, bytesRead: IntRef, callback: CefCallback): Boolean {
        val remaining = data.size - offset
        if (remaining <= 0) {
            bytesRead.set(0)
            return false
        }
        val count = minOf(bytesToRead, remaining)
        System.arraycopy(data, offset, dataOut, 0, count)
        offset += count
        bytesRead.set(count)
        return true
    }
}

/** Pure helpers for [WebResourceHandler], unit-tested without JCEF. */
object WebResources {

    const val ORIGIN = "https://postmanagent.local"
    const val INDEX_URL = "$ORIGIN/index.html"
    private const val ROOT = "/web/"

    fun isOwnUrl(url: String): Boolean = url == ORIGIN || url.startsWith("$ORIGIN/")

    /** `https://postmanagent.local/assets/app.js?v=1` → `assets/app.js`; null if outside the web root. */
    fun resourcePath(url: String): String? {
        if (!isOwnUrl(url)) return null
        val path = try {
            URI(url).path.orEmpty()
        } catch (e: Exception) {
            return null
        }.trimStart('/').ifEmpty { "index.html" }
        if (path.split('/').any { it == ".." || it == "." || it.isEmpty() }) return null
        return path
    }

    fun load(path: String): ByteArray? =
        WebResources::class.java.getResourceAsStream(ROOT + path)?.use { it.readBytes() }

    fun mimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
        "html" -> "text/html"
        "js", "mjs" -> "application/javascript"
        "css" -> "text/css"
        "json", "map" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "ico" -> "image/x-icon"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        else -> "application/octet-stream"
    }
}
