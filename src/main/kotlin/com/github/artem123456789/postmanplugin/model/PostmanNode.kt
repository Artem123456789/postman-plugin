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
    val auth: RequestAuth = RequestAuth.INHERIT,
)

/**
 * A request's authorization. [type] is Postman's auth type (`noauth`, `basic`, `bearer`, `apikey`,
 * `oauth2`, …), or `inherit` when the request has none of its own and uses its folder's or
 * collection's. [params] are the type's settings, e.g. `token` for `bearer`.
 */
data class RequestAuth(val type: String, val params: List<KeyValue> = emptyList()) {
    val isEditable: Boolean get() = type in EDITABLE_TYPES

    companion object {
        const val INHERIT_TYPE = "inherit"
        const val NOAUTH_TYPE = "noauth"
        val INHERIT = RequestAuth(INHERIT_TYPE)

        /** The settings this plugin edits and saves, per editable type. */
        val PARAM_KEYS = mapOf(
            "basic" to listOf("username", "password"),
            "bearer" to listOf("token"),
            "apikey" to listOf("key", "value", "in"),
        )
        val EDITABLE_TYPES = setOf(INHERIT_TYPE, NOAUTH_TYPE) + PARAM_KEYS.keys
    }
}

/** The authorization an `inherit` request gets: the nearest folder's or the collection's; null [auth] for none. */
data class InheritedAuth(val auth: RequestAuth?, val source: String?)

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
