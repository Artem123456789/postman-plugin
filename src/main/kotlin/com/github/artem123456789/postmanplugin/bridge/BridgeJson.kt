package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.model.CollectionNode
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.FolderNode
import com.github.artem123456789.postmanplugin.model.PostmanNode
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.google.gson.JsonDeserializationContext
import com.google.gson.JsonDeserializer
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonSerializationContext
import com.google.gson.JsonSerializer
import java.lang.reflect.Type

/**
 * Gson for bridge messages. A [PostmanNode] is written with two extra fields, `kind`
 * (`workspace`, `collection`, `folder`, `request`, `environment`) and `key`, and is read back by `kind`.
 */
object BridgeJson {

    // serializeNulls: the TypeScript side expects `null`, not a missing field.
    private val plain = GsonBuilder().serializeNulls().create()

    val gson: Gson = GsonBuilder()
        .registerTypeHierarchyAdapter(PostmanNode::class.java, NodeAdapter)
        .serializeNulls()
        .create()

    private object NodeAdapter : JsonSerializer<PostmanNode>, JsonDeserializer<PostmanNode> {

        override fun serialize(src: PostmanNode, typeOfSrc: Type, context: JsonSerializationContext): JsonElement =
            plain.toJsonTree(src).asJsonObject.apply {
                addProperty("kind", kindOf(src))
                addProperty("key", src.key)
            }

        override fun deserialize(json: JsonElement, typeOfT: Type, context: JsonDeserializationContext): PostmanNode {
            val obj = json as? JsonObject ?: throw JsonParseException("A node must be an object")
            val type = when (val kind = obj.get("kind")?.takeIf { it.isJsonPrimitive }?.asString) {
                "workspace" -> WorkspaceNode::class.java
                "collection" -> CollectionNode::class.java
                "folder" -> FolderNode::class.java
                "request" -> RequestNode::class.java
                "environment" -> EnvironmentNode::class.java
                else -> throw JsonParseException("Unknown node kind: $kind")
            }
            val node = plain.fromJson(obj, type)
            // Gson ignores Kotlin nullability: reject nodes with missing required fields.
            requireFields(node)
            return node
        }

        private fun requireFields(node: PostmanNode) {
            @Suppress("SENSELESS_COMPARISON")
            val missing = when (node) {
                is WorkspaceNode -> node.id == null || node.name == null
                is CollectionNode -> node.id == null || node.uid == null || node.name == null || node.workspaceId == null
                is FolderNode -> node.id == null || node.name == null || node.collectionId == null
                is RequestNode -> node.id == null || node.name == null || node.method == null || node.url == null || node.collectionId == null
                is EnvironmentNode -> node.id == null || node.uid == null || node.name == null || node.workspaceId == null
            }
            if (missing) throw JsonParseException("Node is missing required fields")
        }
    }

    fun kindOf(node: PostmanNode): String = when (node) {
        is WorkspaceNode -> "workspace"
        is CollectionNode -> "collection"
        is FolderNode -> "folder"
        is RequestNode -> "request"
        is EnvironmentNode -> "environment"
    }
}
