package com.github.artem123456789.postmanplugin.ui.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WebResourcesTest {

    @Test
    fun `maps own urls to resource paths`() {
        assertEquals("index.html", WebResources.resourcePath("https://postmanagent.local/"))
        assertEquals("index.html", WebResources.resourcePath("https://postmanagent.local"))
        assertEquals("assets/app.js", WebResources.resourcePath("https://postmanagent.local/assets/app.js?v=1#x"))
    }

    @Test
    fun `rejects other origins and path traversal`() {
        assertNull(WebResources.resourcePath("https://evil.example/index.html"))
        assertNull(WebResources.resourcePath("https://postmanagent.local.evil.example/index.html"))
        assertNull(WebResources.resourcePath("https://postmanagent.local/assets/../../secret"))
        assertNull(WebResources.resourcePath("https://postmanagent.local/assets//x.js"))
        assertFalse(WebResources.isOwnUrl("https://postmanagent.localhost/"))
        assertTrue(WebResources.isOwnUrl(WebResources.INDEX_URL))
    }

    @Test
    fun `knows the mime types the build produces`() {
        assertEquals("text/html", WebResources.mimeType("index.html"))
        assertEquals("application/javascript", WebResources.mimeType("assets/index-abc.js"))
        assertEquals("text/css", WebResources.mimeType("assets/index-abc.css"))
        assertEquals("image/svg+xml", WebResources.mimeType("logo.SVG"))
        assertEquals("application/octet-stream", WebResources.mimeType("README"))
    }

    @Test
    fun `the built web ui is on the classpath`() {
        // processResources copies build/webui into /web (see build.gradle.kts).
        val html = WebResources.load("index.html")
        assertNotNull("web/index.html missing: is the buildWebui task wired into processResources?", html)
        assertTrue(String(html!!).contains("Content-Security-Policy"))
    }
}
