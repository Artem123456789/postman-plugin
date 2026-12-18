package com.github.artem123456789.postmanplugin.model

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.ItemDto
import com.google.gson.JsonElement

/** Turns a v2.1 collection into the folder/request tree under its [CollectionNode]. */
object CollectionMapper {

    fun toTree(collection: CollectionNode, detail: CollectionDetailDto): List<TreeItem> =
        detail.item.orEmpty().mapNotNull { toTreeItem(it, collection.id) }

    private fun toTreeItem(item: ItemDto, collectionId: String): TreeItem? {
        val id = idOf(item) ?: return null
        val name = item.name?.takeIf { it.isNotBlank() } ?: UNNAMED
        val request = item.request
        return if (request != null && !request.isJsonNull) {
            TreeItem(RequestNode(id, name, methodOf(request), urlOf(request), collectionId))
        } else {
            TreeItem(FolderNode(id, name, collectionId), item.item.orEmpty().mapNotNull { toTreeItem(it, collectionId) })
        }
    }

    /** The folder/request endpoints take the bare id. A uid is "<ownerId>-<id>". */
    internal fun idOf(item: ItemDto): String? =
        item.id ?: item.uid?.substringAfter('-', "")?.takeIf { it.isNotEmpty() }

    /** `request` is a URL string (implies GET) or an object with `method`. */
    internal fun methodOf(request: JsonElement): String {
        if (!request.isJsonObject) return "GET"
        val method = request.asJsonObject.get("method")
        return if (method != null && method.isJsonPrimitive) method.asString.uppercase() else "GET"
    }

    /** `url` is a string or an object with `raw`. */
    internal fun urlOf(request: JsonElement): String {
        val url = when {
            request.isJsonPrimitive -> return request.asString
            request.isJsonObject -> request.asJsonObject.get("url") ?: return ""
            else -> return ""
        }
        return when {
            url.isJsonPrimitive -> url.asString
            url.isJsonObject -> url.asJsonObject.get("raw")?.takeIf { it.isJsonPrimitive }?.asString.orEmpty()
            else -> ""
        }
    }

    const val UNNAMED = "(unnamed)"
}
