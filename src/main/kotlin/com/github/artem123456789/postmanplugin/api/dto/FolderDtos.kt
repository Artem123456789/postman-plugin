package com.github.artem123456789.postmanplugin.api.dto

import com.google.gson.annotations.SerializedName

/**
 * Body of `POST /collections/{cid}/folders` and `PUT /collections/{cid}/folders/{fid}`.
 * The PUT behaves like a PATCH: null fields are omitted by Gson and left unchanged.
 */
data class FolderBody(
    val name: String? = null,
    val description: String? = null,
    /** Parent folder id, for creating a nested folder. */
    val folder: String? = null,
)

data class FolderDto(
    val id: String? = null,
    val name: String? = null,
    val collection: String? = null,
    val folder: String? = null,
)

data class FolderResponse(
    val data: FolderDto? = null,
    @SerializedName("model_id") val modelId: String? = null,
)
