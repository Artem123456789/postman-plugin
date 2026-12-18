package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.ItemDto
import com.github.artem123456789.postmanplugin.model.CollectionMapper
import com.github.artem123456789.postmanplugin.model.InheritedAuth
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.RequestAuth
import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject

/**
 * Maps Postman's `auth` object (`{"type": "bearer", "bearer": [{"key": "token", "value": "…"}]}`,
 * the same in the request model and in v2.1 collections) to [RequestAuth] and back. No IntelliJ
 * dependencies.
 */
object AuthMapper {

    /** A missing or null `auth` (or one without a type) means the parent's is used. */
    fun fromJson(element: JsonElement?): RequestAuth {
        if (element == null || !element.isJsonObject) return RequestAuth.INHERIT
        val obj = element.asJsonObject
        val type = obj.get("type")?.takeIf { it.isJsonPrimitive }?.asString?.takeIf { it.isNotBlank() }
            ?: return RequestAuth.INHERIT
        return RequestAuth(type, paramsOf(obj.get(type)))
    }

    /** The settings are an array of `{key, value}` (or, in older data, an object of key → value). */
    private fun paramsOf(settings: JsonElement?): List<KeyValue> = when {
        settings == null -> emptyList()
        settings.isJsonArray -> settings.asJsonArray.mapNotNull { entry ->
            val obj = entry.takeIf { it.isJsonObject }?.asJsonObject ?: return@mapNotNull null
            val key = obj.get("key")?.takeIf { it.isJsonPrimitive }?.asString ?: return@mapNotNull null
            KeyValue(key, text(obj.get("value")))
        }
        settings.isJsonObject -> settings.asJsonObject.entrySet().map { (key, value) -> KeyValue(key, text(value)) }
        else -> emptyList()
    }

    private fun text(value: JsonElement?): String = when {
        value == null || value.isJsonNull -> ""
        value.isJsonPrimitive -> value.asString
        else -> value.toString()
    }

    /** The `auth` to save; null for `inherit`. Only the settings this plugin edits are written. */
    fun toJson(auth: RequestAuth): JsonElement? {
        if (auth.type == RequestAuth.INHERIT_TYPE) return null
        val obj = JsonObject().apply { addProperty("type", auth.type) }
        val keys = RequestAuth.PARAM_KEYS[auth.type] ?: return obj
        val values = auth.params.associate { it.key to it.value }
        obj.add(
            auth.type,
            JsonArray().apply {
                for (key in keys) {
                    add(JsonObject().apply {
                        addProperty("key", key)
                        addProperty("value", values[key] ?: if (key == "in") "header" else "")
                        addProperty("type", "string")
                    })
                }
            },
        )
        return obj
    }

    /**
     * The authorization request [requestId] inherits: that of the nearest folder above it with one,
     * else the collection's. Null [InheritedAuth.auth] when nothing above it sets one.
     */
    fun inherited(collection: CollectionDetailDto, requestId: String): InheritedAuth {
        val folders = pathTo(collection.item.orEmpty(), requestId).orEmpty()
        for (folder in folders.asReversed()) {
            val auth = fromJson(folder.auth)
            if (auth.type != RequestAuth.INHERIT_TYPE) return InheritedAuth(auth, folder.name)
        }
        val auth = fromJson(collection.auth)
        return if (auth.type == RequestAuth.INHERIT_TYPE) InheritedAuth(null, null) else InheritedAuth(auth, collection.info?.name)
    }

    /** The folders from the top down to the request, or null if it is not in [items]. */
    private fun pathTo(items: List<ItemDto>, requestId: String): List<ItemDto>? {
        for (item in items) {
            val children = item.item
            if (children == null) {
                if (CollectionMapper.idOf(item) == requestId) return emptyList()
            } else {
                pathTo(children, requestId)?.let { return listOf(item) + it }
            }
        }
        return null
    }
}
