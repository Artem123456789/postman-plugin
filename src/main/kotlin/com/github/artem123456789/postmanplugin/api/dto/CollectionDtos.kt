package com.github.artem123456789.postmanplugin.api.dto

import com.google.gson.JsonElement
import com.google.gson.annotations.SerializedName

const val COLLECTION_SCHEMA_V21 = "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"

/** An entry of `GET /collections?workspace={id}`, also returned by `POST /collections`. */
data class CollectionSummaryDto(
    val id: String? = null,
    val uid: String? = null,
    val name: String? = null,
    val owner: String? = null,
    val updatedAt: String? = null,
)

data class CollectionsResponse(val collections: List<CollectionSummaryDto>? = null)

data class CollectionSummaryResponse(val collection: CollectionSummaryDto? = null)

/** `GET /collections/{uid}`: the full collection in Collection Format v2.1. */
data class CollectionDetailResponse(val collection: CollectionDetailDto? = null)

data class CollectionDetailDto(
    val info: CollectionInfoDto? = null,
    val item: List<ItemDto>? = null,
    /** The collection variables. */
    val variable: List<CollectionVariableDto>? = null,
    /** The collection's authorization, in the same shape as [RequestModelDto.auth]. */
    val auth: JsonElement? = null,
)

data class CollectionVariableDto(
    val key: String? = null,
    val value: String? = null,
    val disabled: Boolean? = null,
)

data class CollectionInfoDto(
    @SerializedName("_postman_id") val postmanId: String? = null,
    val name: String? = null,
    val uid: String? = null,
    val schema: String? = null,
)

/**
 * A v2.1 item: a folder (has `item`) or a request (has `request`).
 * `request` is kept as raw JSON because v2.1 allows it to be either a URL string or an object,
 * and its `url` likewise.
 */
data class ItemDto(
    val id: String? = null,
    val uid: String? = null,
    val name: String? = null,
    val item: List<ItemDto>? = null,
    val request: JsonElement? = null,
    /** A folder's authorization; null means inherited. */
    val auth: JsonElement? = null,
)

/** Body of `POST /collections?workspace={id}`. */
data class CreateCollectionRequest(val collection: NewCollectionDto)

data class NewCollectionDto(val info: NewCollectionInfo, val item: List<Any> = emptyList())

data class NewCollectionInfo(val name: String, val schema: String = COLLECTION_SCHEMA_V21)

/** Body of `PATCH /collections/{id}`: only what is sent is changed. */
data class PatchCollectionRequest(val collection: PatchCollectionDto)

data class PatchCollectionDto(val info: PatchCollectionInfo)

data class PatchCollectionInfo(val name: String)
