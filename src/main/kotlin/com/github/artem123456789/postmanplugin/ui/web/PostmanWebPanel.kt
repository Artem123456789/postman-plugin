package com.github.artem123456789.postmanplugin.ui.web

import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.github.artem123456789.postmanplugin.auth.AuthListener
import com.github.artem123456789.postmanplugin.bridge.BridgeJson
import com.github.artem123456789.postmanplugin.bridge.BridgeRouter
import com.github.artem123456789.postmanplugin.bridge.BridgeUser
import com.github.artem123456789.postmanplugin.bridge.ServicesBackend
import com.github.artem123456789.postmanplugin.util.userMessage
import com.intellij.ide.BrowserUtil
import com.intellij.ide.ui.LafManagerListener
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.util.Disposer
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import com.intellij.util.concurrency.AppExecutorUtil
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefLoadHandlerAdapter
import org.cef.handler.CefRequestHandlerAdapter
import org.cef.handler.CefResourceHandler
import org.cef.handler.CefResourceRequestHandler
import org.cef.handler.CefResourceRequestHandlerAdapter
import org.cef.misc.BoolRef
import org.cef.network.CefRequest
import java.awt.BorderLayout
import javax.swing.JPanel

/**
 * The tool window content: a JCEF browser running the React app from `webui/`, wired to the
 * Kotlin backend through a JSON bridge (see `bridge/BridgeProtocol.kt`).
 *
 * - Page → Kotlin: `window.postmanBridge.post(json)`, backed by a [JBCefJSQuery].
 * - Kotlin → page: `window.__postmanBridgeReceive(json)` via `executeJavaScript`.
 *
 * Bridge calls run on a pooled thread; the API key never leaves Kotlin.
 */
class PostmanWebPanel : JPanel(BorderLayout()), Disposable {

    private val devUrl: String? = System.getProperty(DEV_URL_PROPERTY)?.trim()?.takeIf { it.isNotEmpty() }?.trimEnd('/')
    private val startUrl = devUrl?.let { "$it/" } ?: WebResources.INDEX_URL

    private val browser = JBCefBrowser.createBuilder().build()
    private val query = JBCefJSQuery.create(browser as JBCefBrowserBase)
    private val router = BridgeRouter(ServicesBackend()) { it.userMessage() }
    private val gson = BridgeJson.gson

    init {
        Disposer.register(this, browser)
        Disposer.register(this, query)

        query.addHandler { message ->
            if (isTrustedUrl(browser.cefBrowser.url.orEmpty())) {
                AppExecutorUtil.getAppExecutorService().execute { respond(message) }
            } else {
                thisLogger().warn("Ignoring bridge message from ${browser.cefBrowser.url}")
            }
            null
        }

        browser.jbCefClient.addRequestHandler(RequestHandler(), browser.cefBrowser)
        browser.jbCefClient.addLoadHandler(object : CefLoadHandlerAdapter() {
            override fun onLoadEnd(cefBrowser: CefBrowser, frame: CefFrame, httpStatusCode: Int) {
                if (frame.isMain && isTrustedUrl(frame.url.orEmpty())) installBridge()
            }
        }, browser.cefBrowser)

        val bus = ApplicationManager.getApplication().messageBus.connect(this)
        bus.subscribe(AuthListener.TOPIC, object : AuthListener {
            override fun loggedIn(user: UserDto) =
                sendEvent("auth", mapOf("loggedIn" to true, "user" to BridgeUser(user.displayName, user.username, user.email)))

            override fun loggedOut(reason: String?) =
                sendEvent("auth", mapOf("loggedIn" to false, "reason" to reason))
        })
        bus.subscribe(LafManagerListener.TOPIC, LafManagerListener { sendEvent("theme", IdeTheme.current()) })

        add(browser.component, BorderLayout.CENTER)
        browser.loadURL(startUrl)
    }

    private fun installBridge() {
        val script = """
            (function () {
              if (!window.postmanBridge) {
                window.postmanBridge = { post: function (message) { ${query.inject("message")} } };
              }
              window.dispatchEvent(new Event('postmanbridgeready'));
            })();
        """.trimIndent()
        execute(script)
        sendEvent("theme", IdeTheme.current())
    }

    private fun respond(message: String) {
        val response = try {
            router.dispatch(message)
        } catch (e: Throwable) {
            thisLogger().error("Bridge dispatch failed", e)
            return
        }
        deliver(response)
    }

    private fun sendEvent(name: String, payload: Any?) {
        val event = mapOf("event" to name, "payload" to payload)
        deliver(gson.toJson(event))
    }

    /** Passes [json] to the page as a JS string literal, so the page parses it itself. */
    private fun deliver(json: String) {
        execute("window.__postmanBridgeReceive && window.__postmanBridgeReceive(${gson.toJson(json)});")
    }

    private fun execute(script: String) {
        val cefBrowser = browser.cefBrowser
        cefBrowser.executeJavaScript(script, cefBrowser.url, 0)
    }

    private fun isTrustedUrl(url: String): Boolean =
        WebResources.isOwnUrl(url) || (devUrl != null && (url == devUrl || url.startsWith("$devUrl/")))

    /** Serves the bundled UI and keeps the browser on it: other links open in the system browser. */
    private inner class RequestHandler : CefRequestHandlerAdapter() {

        override fun onBeforeBrowse(
            browser: CefBrowser?,
            frame: CefFrame?,
            request: CefRequest,
            userGesture: Boolean,
            isRedirect: Boolean,
        ): Boolean {
            val url = request.url.orEmpty()
            if (isTrustedUrl(url) || url.startsWith("devtools:") || url == "about:blank") return false
            if (url.startsWith("https://") || url.startsWith("http://")) BrowserUtil.browse(url)
            return true // cancel the navigation
        }

        override fun getResourceRequestHandler(
            browser: CefBrowser?,
            frame: CefFrame?,
            request: CefRequest,
            isNavigation: Boolean,
            isDownload: Boolean,
            requestInitiator: String?,
            disableDefaultHandling: BoolRef?,
        ): CefResourceRequestHandler? {
            if (!WebResources.isOwnUrl(request.url.orEmpty())) return null
            return object : CefResourceRequestHandlerAdapter() {
                override fun getResourceHandler(browser: CefBrowser?, frame: CefFrame?, request: CefRequest?): CefResourceHandler =
                    WebResourceHandler()
            }
        }
    }

    override fun dispose() = Unit

    companion object {
        /** Load the UI from a Vite dev server instead, e.g. `-Dpostmanagent.webui.devUrl=http://localhost:5173`. */
        const val DEV_URL_PROPERTY = "postmanagent.webui.devUrl"
    }
}
