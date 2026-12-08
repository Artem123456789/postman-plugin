package com.github.artem123456789.postmanplugin.util

import com.github.artem123456789.postmanplugin.PostmanBundle.message
import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.http.RequestCancelledException
import com.github.artem123456789.postmanplugin.http.RequestExecutionException

/** User-facing text for an error from the API layer. Shown by the web UI as-is. */
fun Throwable.userMessage(): String {
    val detail = message?.takeIf { it.isNotBlank() }
    return when (this) {
        is PostmanApiException.Unauthorized -> message("error.unauthorized")
        is PostmanApiException.Forbidden -> message("error.forbidden", detail ?: "")
        is PostmanApiException.NotFound -> message("error.notFound")
        is PostmanApiException.RateLimited ->
            retryAfterSeconds?.let { message("error.rateLimited.retry", it) } ?: message("error.rateLimited")
        is PostmanApiException.Http -> message("error.http", status, detail ?: "")
        is PostmanApiException.Network -> message("error.network", detail ?: "")
        is RequestExecutionException -> message("error.request", detail ?: "")
        is RequestCancelledException -> message("error.cancelled")
        else -> detail ?: javaClass.simpleName
    }
}
