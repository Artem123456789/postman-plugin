package com.github.artem123456789.postmanplugin.http

import com.intellij.openapi.components.Service
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.util.net.ssl.CertificateManager
import java.net.http.HttpClient
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap

/**
 * Sends requests for the page and lets it cancel them by the id it chose. [send] blocks: call it off
 * the EDT. The IDE's proxy settings apply through the default `ProxySelector`, which the IDE installs.
 */
@Service(Service.Level.APP)
class HttpExecutorService {

    private val inFlight = ConcurrentHashMap<String, HttpExecutor.Pending>()

    /** Cancels that arrived before their request started. */
    private val cancelledEarly = ConcurrentHashMap.newKeySet<String>()

    private val executor: HttpExecutor by lazy {
        val builder = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
        try {
            // Trusts the certificates configured in the IDE (Settings | Tools | Server Certificates).
            builder.sslContext(CertificateManager.getInstance().sslContext)
        } catch (e: Exception) {
            thisLogger().warn("Falling back to the JDK default SSL context", e)
        }
        HttpExecutor(builder.build())
    }

    fun send(sendId: String, request: OutgoingRequest): HttpResult {
        if (cancelledEarly.remove(sendId)) throw RequestCancelledException()
        val pending = executor.start(request)
        inFlight[sendId] = pending
        try {
            if (cancelledEarly.remove(sendId)) pending.cancel()
            return pending.await()
        } finally {
            inFlight.remove(sendId, pending)
        }
    }

    fun cancel(sendId: String) {
        val pending = inFlight[sendId]
        if (pending != null) {
            pending.cancel()
        } else {
            // Late cancels of finished requests also land here; keep the set small.
            if (cancelledEarly.size > 100) cancelledEarly.clear()
            cancelledEarly += sendId
        }
    }
}
