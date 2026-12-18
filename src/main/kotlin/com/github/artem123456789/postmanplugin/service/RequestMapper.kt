package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.DataOptionsDto
import com.github.artem123456789.postmanplugin.api.dto.FormDataDto
import com.github.artem123456789.postmanplugin.api.dto.HeaderDto
import com.github.artem123456789.postmanplugin.api.dto.QueryParamDto
import com.github.artem123456789.postmanplugin.api.dto.RawOptionsDto
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.RequestBody
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode

/** The fields of a request-model PUT, plus the fields that must be sent as an explicit `null`. */
data class RequestChanges(val dto: RequestModelDto, val clear: Set<String> = emptySet())

/** Maps Postman's request model to [RequestDetails] and back. No IntelliJ dependencies. */
object RequestMapper {

    fun toDetails(dto: RequestModelDto, request: RequestNode): RequestDetails = RequestDetails(
        name = dto.name?.takeIf { it.isNotBlank() } ?: request.name,
        method = dto.method?.uppercase() ?: request.method,
        url = dto.url ?: request.url,
        params = dto.queryParams.orEmpty().mapNotNull { p ->
            p.key?.let { KeyValue(it, p.value.orEmpty(), p.enabled != false) }
        },
        headers = dto.headerData.orEmpty().mapNotNull { h ->
            h.key?.let { KeyValue(it, h.value.orEmpty(), h.enabled != false) }
        },
        body = bodyOf(dto),
        auth = AuthMapper.fromJson(dto.auth),
    )

    private fun bodyOf(dto: RequestModelDto): RequestBody {
        val mode = dto.dataMode?.takeIf { it.isNotBlank() } ?: return RequestBody.NONE
        val data = dto.data.orEmpty().filter { it.key != null }
        return RequestBody(
            mode = mode,
            raw = dto.rawModeData.orEmpty(),
            language = dto.dataOptions?.raw?.language?.takeIf { it.isNotBlank() } ?: "text",
            urlencoded = if (mode == "urlencoded") data.map { KeyValue(it.key!!, it.value.orEmpty(), it.enabled != false) } else emptyList(),
            formdata = if (mode == "formdata") {
                data.map { FormField(it.key!!, it.value.orEmpty(), it.enabled != false, it.type ?: "text", it.src) }
            } else {
                emptyList()
            },
        )
    }

    /**
     * Name, method, URL, query params and headers are always sent. The body only when [includeBody]
     * is set, so a body in a mode this plugin cannot edit (binary, GraphQL) is never overwritten. The
     * authorization likewise only when [includeAuth] is set; `inherit` is saved as an explicit `auth: null`.
     */
    fun toChanges(details: RequestDetails, includeBody: Boolean, includeAuth: Boolean = false): RequestChanges {
        val changes = bodyChanges(details, includeBody)
        if (!includeAuth) return changes
        val auth = AuthMapper.toJson(details.auth)
        return if (auth == null) changes.copy(clear = changes.clear + "auth") else changes.copy(dto = changes.dto.copy(auth = auth))
    }

    private fun bodyChanges(details: RequestDetails, includeBody: Boolean): RequestChanges {
        val base = RequestModelDto(
            name = details.name,
            method = details.method,
            url = details.url,
            queryParams = details.params.map { QueryParamDto(key = it.key, value = it.value, equals = true, enabled = it.enabled) },
            headerData = details.headers.map { HeaderDto(key = it.key, value = it.value, enabled = it.enabled) },
            headers = headersText(details.headers),
        )
        if (!includeBody) return RequestChanges(base)
        val body = details.body
        return when (body.mode) {
            "raw" -> RequestChanges(
                base.copy(
                    dataMode = "raw",
                    rawModeData = body.raw,
                    dataOptions = DataOptionsDto(RawOptionsDto(body.language)),
                ),
            )
            "urlencoded" -> RequestChanges(
                base.copy(
                    dataMode = "urlencoded",
                    data = body.urlencoded.map { FormDataDto(key = it.key, value = it.value, type = "text", enabled = it.enabled) },
                ),
            )
            "formdata" -> RequestChanges(
                base.copy(
                    dataMode = "formdata",
                    data = body.formdata.map {
                        if (it.type == "file") {
                            FormDataDto(key = it.key, type = "file", src = it.src, enabled = it.enabled)
                        } else {
                            FormDataDto(key = it.key, value = it.value, type = "text", enabled = it.enabled)
                        }
                    },
                ),
            )
            "none" -> RequestChanges(base.copy(data = emptyList()), clear = setOf("dataMode", "rawModeData"))
            // Binary and GraphQL bodies cannot be edited here: leave them as they are.
            else -> RequestChanges(base)
        }
    }

    /** The legacy `headers` text: one `Key: Value` line per header, disabled ones commented out. */
    internal fun headersText(headers: List<KeyValue>): String =
        headers.joinToString("") { (if (it.enabled) "" else "// ") + "${it.key}: ${it.value}\n" }
}
