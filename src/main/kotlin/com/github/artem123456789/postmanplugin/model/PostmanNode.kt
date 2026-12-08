package com.github.artem123456789.postmanplugin.model

import com.google.gson.JsonElement

/**
 * The domain objects shown in the explorer trees: workspace → collection → folder* → request, and
 * workspace → environment.
 */
sealed interface PostmanNode {
    val id: String
    val name: String

    /** Unique across node types; used to restore tree expansion and selection after a reload. */
    val key: String
}

data class WorkspaceNode(
    override val id: String,
    override val name: String,
    val type: String?,
) : PostmanNode {
    override val key: String get() = workspaceKey(id)
}

data class CollectionNode(
    override val id: String,
    val uid: String,
    override val name: String,
    val workspaceId: String,
) : PostmanNode {
    override val key: String get() = collectionKey(id)
}

data class FolderNode(
    override val id: String,
    override val name: String,
    val collectionId: String,
) : PostmanNode {
    override val key: String get() = "folder:$id"
}

data class RequestNode(
    override val id: String,
    override val name: String,
    val method: String,
    val url: String,
    val collectionId: String,
) : PostmanNode {
    override val key: String get() = "request:$id"
}

fun workspaceKey(workspaceId: String) = "workspace:$workspaceId"

fun collectionKey(collectionId: String) = "collection:$collectionId"

/** A node with its already-known children (folders and requests come with their collection). */
data class TreeItem(val node: PostmanNode, val children: List<TreeItem> = emptyList())

/** A key/value row: a query parameter, header, urlencoded field or variable. */
data class KeyValue(val key: String, val value: String, val enabled: Boolean = true)

/** A form-data field. A `file` field keeps Postman's opaque [src] so it can be saved back unchanged. */
data class FormField(
    val key: String,
    val value: String,
    val enabled: Boolean = true,
    val type: String = "text",
    val src: JsonElement? = null,
)

/**
 * A request body. [mode] is Postman's `dataMode`, with `none` for no body: `none`, `raw`, `urlencoded`,
 * `formdata`, `binary` or `graphql`. Only the fields of the current mode matter.
 */
data class RequestBody(
    val mode: String,
    val raw: String = "",
    /** The raw body's language: `text`, `json`, `xml`, `html` or `javascript`. */
    val language: String = "text",
    val urlencoded: List<KeyValue> = emptyList(),
    val formdata: List<FormField> = emptyList(),
) {
    val isEditable: Boolean get() = mode in EDITABLE_BODY_MODES

    companion object {
        val NONE = RequestBody("none")
        val EDITABLE_BODY_MODES = setOf("none", "raw", "urlencoded", "formdata")
    }
}

/** The editable part of a request, as shown in the request editor. */
data class RequestDetails(
    val name: String,
    val method: String,
    val url: String,
    /** Every query parameter, disabled ones included; the enabled ones are also in [url]. */
    val params: List<KeyValue>,
    val headers: List<KeyValue>,
    val body: RequestBody,
)

data class EnvironmentNode(
    override val id: String,
    val uid: String,
    override val name: String,
    val workspaceId: String,
) : PostmanNode {
    override val key: String get() = "environment:$id"
}

/** An environment variable. A [secret] value is masked in the editor. */
data class Variable(val key: String, val value: String, val enabled: Boolean = true, val secret: Boolean = false)

data class EnvironmentDetails(val name: String, val values: List<Variable>)

val HTTP_METHODS = listOf("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")
