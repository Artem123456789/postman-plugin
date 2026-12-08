package com.github.artem123456789.postmanplugin.api

/**
 * Errors raised by [PostmanApiClient]. [message] carries the server's explanation when there is one;
 * user-facing text is produced in the UI layer (see `util/Notifications.kt`).
 */
sealed class PostmanApiException(message: String?, cause: Throwable? = null) : RuntimeException(message, cause) {

    /** 401: the API key is missing, invalid or revoked. */
    class Unauthorized(message: String?) : PostmanApiException(message)

    /** 403: the key is valid but lacks access to the resource. */
    class Forbidden(message: String?) : PostmanApiException(message)

    /** 404: the workspace, collection, folder or request does not exist (anymore). */
    class NotFound(message: String?) : PostmanApiException(message)

    /** 429: Postman's rate limit was hit. */
    class RateLimited(val retryAfterSeconds: Long?, message: String?) : PostmanApiException(message)

    /** Any other non-2xx status, or a 2xx body that could not be parsed. */
    class Http(val status: Int, message: String?) : PostmanApiException(message)

    /** The request never got a response (DNS, TLS, timeout, offline...). */
    class Network(cause: Throwable) : PostmanApiException(cause.message ?: cause.javaClass.simpleName, cause)
}
