package com.github.artem123456789.postmanplugin.http

import com.github.artem123456789.postmanplugin.model.KeyValue
import java.io.ByteArrayOutputStream
import java.net.ConnectException
import java.net.URI
import java.net.URLEncoder
import java.net.UnknownHostException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpRequest.BodyPublisher
import java.net.http.HttpRequest.BodyPublishers
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CancellationException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.ExecutionException
import java.util.concurrent.Flow

/**
 * Sends the user's own requests (not Postman API calls: no API key is ever added). It has no
 * IntelliJ dependencies, so it can be unit-tested against a local HTTP server.
 */
class HttpExecutor(private val client: HttpClient) {

    /** A request on its way. [await] blocks until the response is read; [cancel] aborts it. */
    class Pending internal constructor(
        private val future: CompletableFuture<HttpResponse<CappedBody>>,
        private val startedAt: Long,
        private val notes: List<String>,
    ) {
        fun cancel() {
            future.cancel(true)
        }

        fun await(): HttpResult {
            val response = try {
                future.get()
            } catch (e: CancellationException) {
                throw RequestCancelledException()
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                future.cancel(true)
                throw RequestCancelledException()
            } catch (e: ExecutionException) {
                val cause = e.cause ?: e
                if (cause is CancellationException) throw RequestCancelledException()
                throw RequestExecutionException(describe(cause), cause)
            }
            return toResult(response, startedAt, notes)
        }
    }

    /** Builds and starts the request. Throws [RequestExecutionException] if it cannot be built. */
    fun start(request: OutgoingRequest): Pending {
        val prepared = prepare(request)
        val startedAt = System.nanoTime()
        val future = client.sendAsync(prepared.request) { CappedBodySubscriber(MAX_BODY_BYTES) }
        return Pending(future, startedAt, prepared.notes)
    }

    /** Sends and waits for the response. */
    fun send(request: OutgoingRequest): HttpResult = start(request).await()

    internal data class Prepared(val request: HttpRequest, val notes: List<String>)

    internal fun prepare(request: OutgoingRequest): Prepared {
        val notes = mutableListOf<String>()
        val uri = parseUrl(request.url)
        val method = request.method.trim().uppercase().ifEmpty { "GET" }
        if (!method.all { it.isLetterOrDigit() || it == '-' || it == '_' }) throw RequestExecutionException("Invalid method: $method")

        val builder = HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(request.timeoutSeconds?.takeIf { it > 0 } ?: DEFAULT_TIMEOUT_SECONDS))
        // Plain http: no h2c upgrade attempt, which some servers mishandle.
        if (uri.scheme.equals("http", ignoreCase = true)) builder.version(HttpClient.Version.HTTP_1_1)

        val headers = request.headers.filter { it.enabled && it.key.isNotBlank() }.map { it.copy(key = it.key.trim()) }
        val body = bodyOf(request.body, notes)
        val sent = mutableSetOf<String>()
        for (header in headers) {
            val name = header.key.lowercase()
            if (name in RESTRICTED_HEADERS) {
                notes += "Header \"${header.key}\" was not sent: the HTTP client sets it itself."
                continue
            }
            val value = if (name == "content-type" && body.contentType?.startsWith(MULTIPART) == true &&
                header.value.trim().lowercase().startsWith(MULTIPART)
            ) {
                // A multipart body needs our boundary.
                body.contentType
            } else {
                header.value
            }
            try {
                builder.header(header.key, value)
                sent += name
            } catch (e: IllegalArgumentException) {
                notes += "Header \"${header.key}\" was not sent: ${e.message}"
            }
        }
        if ("content-type" !in sent && body.contentType != null) builder.header("Content-Type", body.contentType)
        if ("user-agent" !in sent) builder.header("User-Agent", USER_AGENT)
        if ("accept" !in sent) builder.header("Accept", "*/*")
        builder.method(method, body.publisher)
        return Prepared(builder.build(), notes)
    }

    private class Body(val publisher: BodyPublisher, val contentType: String?)

    private fun bodyOf(body: OutgoingBody, notes: MutableList<String>): Body = when (body.mode) {
        "raw" -> if (body.raw.isEmpty()) {
            Body(BodyPublishers.noBody(), null)
        } else {
            Body(BodyPublishers.ofString(body.raw, StandardCharsets.UTF_8), RAW_CONTENT_TYPES[body.language] ?: "text/plain")
        }
        "urlencoded" -> {
            val form = body.fields.filter { it.enabled && it.key.isNotEmpty() }
                .joinToString("&") { "${formEncode(it.key)}=${formEncode(it.value)}" }
            Body(BodyPublishers.ofString(form, StandardCharsets.UTF_8), "application/x-www-form-urlencoded")
        }
        "formdata" -> {
            val boundary = "----PostmanAgent" + UUID.randomUUID().toString().replace("-", "")
            val out = StringBuilder()
            for (field in body.fields.filter { it.enabled && it.key.isNotEmpty() }) {
                if (field.type == "file") {
                    notes += "File field \"${field.key}\" was not sent: files are not supported yet."
                    continue
                }
                out.append("--").append(boundary).append("\r\n")
                    .append("Content-Disposition: form-data; name=\"").append(field.key.replace("\"", "%22")).append("\"\r\n\r\n")
                    .append(field.value).append("\r\n")
            }
            out.append("--").append(boundary).append("--\r\n")
            Body(BodyPublishers.ofString(out.toString(), StandardCharsets.UTF_8), "$MULTIPART; boundary=$boundary")
        }
        "none", "" -> Body(BodyPublishers.noBody(), null)
        else -> {
            notes += "The \"${body.mode}\" body was not sent: this body mode is not supported yet."
            Body(BodyPublishers.noBody(), null)
        }
    }

    companion object {
        const val DEFAULT_TIMEOUT_SECONDS = 300L
        const val MAX_BODY_BYTES = 10 * 1024 * 1024
        const val MAX_IMAGE_BYTES = 5 * 1024 * 1024
        const val USER_AGENT = "PostmanAgent"
        private const val MULTIPART = "multipart/form-data"

        /** Headers java.net.http refuses to set. */
        private val RESTRICTED_HEADERS = setOf("connection", "content-length", "expect", "host", "upgrade")

        private val RAW_CONTENT_TYPES = mapOf(
            "text" to "text/plain",
            "json" to "application/json",
            "xml" to "application/xml",
            "html" to "text/html",
            "javascript" to "application/javascript",
        )

        /** Characters `URI` rejects but users type (or that come from unresolved `{{vars}}`). */
        private const val UNSAFE_URL_CHARS = " \"<>\\^`{|}"

        /** Accepts URLs without a scheme, like Postman (`localhost:8080/x` → `http://localhost:8080/x`). */
        internal fun parseUrl(raw: String): URI {
            val trimmed = raw.trim()
            if (trimmed.isEmpty()) throw RequestExecutionException("Enter a URL")
            val withScheme = if (Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://").containsMatchIn(trimmed)) trimmed else "http://$trimmed"
            val escaped = buildString {
                for (ch in withScheme) {
                    if (ch in UNSAFE_URL_CHARS) {
                        ch.toString().toByteArray(StandardCharsets.UTF_8).forEach { append('%').append("%02X".format(it)) }
                    } else {
                        append(ch)
                    }
                }
            }
            val uri = try {
                URI(escaped)
            } catch (e: Exception) {
                throw RequestExecutionException("Invalid URL: $raw")
            }
            val scheme = uri.scheme?.lowercase()
            if (scheme != "http" && scheme != "https") throw RequestExecutionException("Only http and https URLs can be sent")
            if (uri.host.isNullOrEmpty()) throw RequestExecutionException("Invalid URL (no host): $raw")
            return uri
        }

        private fun formEncode(value: String) = URLEncoder.encode(value, StandardCharsets.UTF_8)

        internal fun describe(error: Throwable): String = when (error) {
            is HttpTimeoutException -> "The request timed out"
            is UnknownHostException -> "Unknown host ${error.message.orEmpty()}".trim()
            is ConnectException -> error.message?.takeIf { it.isNotBlank() } ?: "Connection refused"
            else -> error.message?.takeIf { it.isNotBlank() } ?: error.javaClass.simpleName
        }

        internal fun toResult(response: HttpResponse<CappedBody>, startedAt: Long, notes: List<String>): HttpResult {
            val captured = response.body()
            val headers = response.headers().map()
                .filterKeys { !it.startsWith(":") }
                .flatMap { (key, values) -> values.map { KeyValue(key, it) } }
            val contentType = response.headers().firstValue("Content-Type").orElse(null)
            val bytes = captured.bytes
            val size = if (captured.truncated) {
                response.headers().firstValueAsLong("Content-Length").orElse(bytes.size.toLong())
            } else {
                bytes.size.toLong()
            }
            var body: String? = null
            var base64: String? = null
            when {
                bytes.isEmpty() -> body = ""
                isImage(contentType) -> if (!captured.truncated && bytes.size <= MAX_IMAGE_BYTES) base64 = Base64.getEncoder().encodeToString(bytes)
                isTextType(contentType) -> body = String(bytes, charsetOf(contentType))
                else -> body = strictUtf8(bytes)
            }
            return HttpResult(
                status = response.statusCode(),
                headers = headers,
                body = body,
                bodyBase64 = base64,
                contentType = contentType,
                size = size,
                timeMs = (captured.completedAt - startedAt) / 1_000_000,
                truncated = captured.truncated,
                url = response.uri().toString(),
                notes = notes,
            )
        }

        private fun mimeOf(contentType: String?) = contentType?.substringBefore(';')?.trim()?.lowercase().orEmpty()

        private fun isImage(contentType: String?) = mimeOf(contentType).startsWith("image/") && mimeOf(contentType) != "image/svg+xml"

        internal fun isTextType(contentType: String?): Boolean {
            val mime = mimeOf(contentType)
            if (mime.isEmpty()) return false
            return mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("+json") || mime.endsWith("xml") ||
                mime.contains("javascript") || mime.contains("ecmascript") || mime.endsWith("x-www-form-urlencoded") ||
                mime.contains("graphql") || mime.contains("yaml") || mime.endsWith("csv")
        }

        private fun charsetOf(contentType: String?): Charset {
            val name = contentType?.split(';')?.drop(1)?.map { it.trim() }
                ?.firstOrNull { it.startsWith("charset=", ignoreCase = true) }
                ?.substringAfter('=')?.trim('"', ' ')
            return try {
                if (name.isNullOrEmpty()) StandardCharsets.UTF_8 else Charset.forName(name)
            } catch (e: Exception) {
                StandardCharsets.UTF_8
            }
        }

        /** The body as text if it is valid UTF-8 without NUL characters, else null (binary). */
        private fun strictUtf8(bytes: ByteArray): String? {
            val text: CharBuffer = try {
                StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
            } catch (e: CharacterCodingException) {
                // A truncated body can end in the middle of a character: retry without the tail.
                return if (bytes.size > 4) strictUtf8Prefix(bytes) else null
            }
            return text.toString().takeUnless { it.contains('\u0000') }
        }

        private fun strictUtf8Prefix(bytes: ByteArray): String? {
            for (cut in 1..3) {
                try {
                    val text = StandardCharsets.UTF_8.newDecoder()
                        .onMalformedInput(CodingErrorAction.REPORT)
                        .decode(ByteBuffer.wrap(bytes, 0, bytes.size - cut)).toString()
                    return text.takeUnless { it.contains('\u0000') }
                } catch (e: CharacterCodingException) {
                    continue
                }
            }
            return null
        }
    }
}

/** The first [HttpExecutor.MAX_BODY_BYTES] of a response body. */
class CappedBody(val bytes: ByteArray, val truncated: Boolean, val completedAt: Long)

/** Collects at most [limit] bytes, then cancels the rest of the body. */
internal class CappedBodySubscriber(private val limit: Int) : HttpResponse.BodySubscriber<CappedBody> {
    private val result = CompletableFuture<CappedBody>()
    private val out = ByteArrayOutputStream()
    private var truncated = false
    private var subscription: Flow.Subscription? = null

    override fun getBody(): CompletionStage<CappedBody> = result

    override fun onSubscribe(subscription: Flow.Subscription) {
        this.subscription = subscription
        subscription.request(Long.MAX_VALUE)
    }

    override fun onNext(item: List<ByteBuffer>) {
        if (truncated) return
        for (buffer in item) {
            val count = minOf(limit - out.size(), buffer.remaining())
            val chunk = ByteArray(count)
            buffer.get(chunk)
            out.write(chunk)
            if (buffer.hasRemaining()) {
                truncated = true
                break
            }
        }
        if (truncated) {
            subscription?.cancel()
            complete()
        }
    }

    override fun onError(throwable: Throwable) {
        result.completeExceptionally(throwable)
    }

    override fun onComplete() = complete()

    private fun complete() {
        result.complete(CappedBody(out.toByteArray(), truncated, System.nanoTime()))
    }
}
