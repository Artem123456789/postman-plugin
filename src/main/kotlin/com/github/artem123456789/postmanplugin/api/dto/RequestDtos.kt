package com.github.artem123456789.postmanplugin.api.dto

import com.google.gson.JsonElement
import com.google.gson.annotations.SerializedName

data class HeaderDto(
    val key: String? = null,
    val value: String? = null,
    val description: String? = null,
    /** `false` for a header that is switched off in Postman; null means enabled. */
    val enabled: Boolean? = null,
)

/** A query parameter of the request model. Disabled ones are not part of `url`. */
data class QueryParamDto(
    val key: String? = null,
    val value: String? = null,
    val equals: Boolean? = null,
    val description: String? = null,
    val enabled: Boolean? = null,
)

/** A form-data or urlencoded field (`data`). `type` is `text` or `file`; a file's path (or list of paths) is in `src`. */
data class FormDataDto(
    val key: String? = null,
    val value: String? = null,
    val type: String? = null,
    val src: JsonElement? = null,
    val description: String? = null,
    val enabled: Boolean? = null,
)

data class DataOptionsDto(val raw: RawOptionsDto? = null)

/** `language` is `text`, `json`, `xml`, `html` or `javascript`. */
data class RawOptionsDto(val language: String? = null)

/**
 * The request model used by the `/collections/{cid}/requests` endpoints (not the v2.1 item format).
 * Used for GET responses and for POST/PUT bodies. The PUT behaves like a PATCH: null fields are
 * omitted by Gson and left unchanged.
 */
data class RequestModelDto(
    val id: String? = null,
    val name: String? = null,
    val method: String? = null,
    val url: String? = null,
    val description: String? = null,
    val headerData: List<HeaderDto>? = null,
    /** The same headers as `Key: Value` lines; disabled ones start with `// `. */
    val headers: String? = null,
    val queryParams: List<QueryParamDto>? = null,
    /** `raw`, `urlencoded`, `formdata`, `binary`, `graphql` or null. */
    val dataMode: String? = null,
    val rawModeData: String? = null,
    /** The fields of a `urlencoded` or `formdata` body. */
    val data: List<FormDataDto>? = null,
    val dataOptions: DataOptionsDto? = null,
    /** `{"type": "bearer", "bearer": [{"key": "token", "value": "…"}]}`; null means inherited from the parent. */
    val auth: JsonElement? = null,
    val folder: String? = null,
    val collection: String? = null,
)

data class RequestModelResponse(
    val data: RequestModelDto? = null,
    @SerializedName("model_id") val modelId: String? = null,
)
