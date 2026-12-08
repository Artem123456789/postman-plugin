package com.github.artem123456789.postmanplugin.http

import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.KeyValue

/**
 * A request to send, as built by the page: variables are already resolved. Rows that are switched
 * off are skipped here too.
 */
data class OutgoingRequest(
    val method: String,
    val url: String,
    val headers: List<KeyValue> = emptyList(),
    val body: OutgoingBody = OutgoingBody(),
    /** Null for the default ([HttpExecutor.DEFAULT_TIMEOUT_SECONDS]). */
    val timeoutSeconds: Long? = null,
)

/**
 * [mode] is `none`, `raw`, `urlencoded` or `formdata`. [fields] holds the urlencoded or form-data
 * fields; form-data `file` fields are not sent.
 */
data class OutgoingBody(
    val mode: String = "none",
    val raw: String = "",
    val language: String = "text",
    val fields: List<FormField> = emptyList(),
)

/**
 * The response to a sent request. A non-2xx status is a normal result.
 *
 * The body is in [body] when it is text, in [bodyBase64] when it is an image that is small enough to
 * show, and in neither for other binary content ([size] is still set).
 */
data class HttpResult(
    val status: Int,
    val headers: List<KeyValue>,
    val body: String?,
    val bodyBase64: String?,
    val contentType: String?,
    /** Bytes received (or the Content-Length of a truncated body, if known). */
    val size: Long,
    val timeMs: Long,
    /** The body was longer than [HttpExecutor.MAX_BODY_BYTES] and was cut. */
    val truncated: Boolean,
    /** The URL of the final response, after redirects. */
    val url: String,
    /** What could not be sent as asked, e.g. a header the HTTP client sets itself. */
    val notes: List<String>,
)

/** The request could not be sent or no response came back: bad URL, connection refused, timeout... */
class RequestExecutionException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

/** The request was cancelled from the page. */
class RequestCancelledException : RuntimeException("Request cancelled")
