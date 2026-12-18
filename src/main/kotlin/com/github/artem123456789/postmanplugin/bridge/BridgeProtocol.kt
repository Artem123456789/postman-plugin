package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.http.RequestCancelledException
import com.github.artem123456789.postmanplugin.http.RequestExecutionException
import com.google.gson.JsonElement
import com.google.gson.JsonObject

/*
 * The JSON messages exchanged with the web UI (webui/src/bridge/types.ts mirrors these):
 *
 *   JS -> Kotlin   {"id": 7, "method": "collections.list", "params": {...}}
 *   Kotlin -> JS   {"id": 7, "ok": true,  "result": ...}
 *                  {"id": 7, "ok": false, "error": {"code": "notFound", "message": "..."}}
 *                  {"event": "auth", "payload": {...}}
 */

data class BridgeRequest(val id: Long, val method: String, val params: JsonObject)

data class BridgeErrorInfo(val code: String, val message: String)

/** A malformed call from the page: unknown method, missing or wrong parameter. */
class BridgeException(message: String) : RuntimeException(message)

object BridgeErrorCodes {
    const val UNAUTHORIZED = "unauthorized"
    const val FORBIDDEN = "forbidden"
    const val NOT_FOUND = "notFound"
    const val RATE_LIMITED = "rateLimited"
    const val HTTP = "http"
    const val NETWORK = "network"
    const val BAD_REQUEST = "badRequest"
    const val INTERNAL = "internal"

    /** A request the user sent (not a Postman API call) failed: bad URL, connection refused, timeout. */
    const val REQUEST_FAILED = "requestFailed"
    const val CANCELLED = "cancelled"

    fun of(error: Throwable): String = when (error) {
        is PostmanApiException.Unauthorized -> UNAUTHORIZED
        is PostmanApiException.Forbidden -> FORBIDDEN
        is PostmanApiException.NotFound -> NOT_FOUND
        is PostmanApiException.RateLimited -> RATE_LIMITED
        is PostmanApiException.Http -> HTTP
        is PostmanApiException.Network -> NETWORK
        is BridgeException -> BAD_REQUEST
        is RequestExecutionException -> REQUEST_FAILED
        is RequestCancelledException -> CANCELLED
        else -> INTERNAL
    }
}

/** The user as shown in the UI. */
data class BridgeUser(val name: String, val username: String?, val email: String?)

/*
 * Shapes the page sends back. Every field is nullable because Gson ignores Kotlin nullability and
 * defaults; BridgeRouter checks them and builds the model objects.
 */

data class BridgeKeyValueIn(val key: String? = null, val value: String? = null, val enabled: Boolean? = null)

data class BridgeFormFieldIn(
    val key: String? = null,
    val value: String? = null,
    val enabled: Boolean? = null,
    val type: String? = null,
    val src: JsonElement? = null,
)

data class BridgeRequestBodyIn(
    val mode: String? = null,
    val raw: String? = null,
    val language: String? = null,
    val urlencoded: List<BridgeKeyValueIn?>? = null,
    val formdata: List<BridgeFormFieldIn?>? = null,
)

data class BridgeRequestDetailsIn(
    val name: String? = null,
    val method: String? = null,
    val url: String? = null,
    val params: List<BridgeKeyValueIn?>? = null,
    val headers: List<BridgeKeyValueIn?>? = null,
    val body: BridgeRequestBodyIn? = null,
    val auth: BridgeRequestAuthIn? = null,
)

data class BridgeRequestAuthIn(val type: String? = null, val params: List<BridgeKeyValueIn?>? = null)

data class BridgeVariableIn(
    val key: String? = null,
    val value: String? = null,
    val enabled: Boolean? = null,
    val secret: Boolean? = null,
)

data class BridgeEnvironmentDetailsIn(val name: String? = null, val values: List<BridgeVariableIn?>? = null)

data class BridgeOutgoingBodyIn(
    val mode: String? = null,
    val raw: String? = null,
    val language: String? = null,
    val fields: List<BridgeFormFieldIn?>? = null,
)

data class BridgeOutgoingRequestIn(
    val method: String? = null,
    val url: String? = null,
    val headers: List<BridgeKeyValueIn?>? = null,
    val body: BridgeOutgoingBodyIn? = null,
    val timeoutSeconds: Long? = null,
)
