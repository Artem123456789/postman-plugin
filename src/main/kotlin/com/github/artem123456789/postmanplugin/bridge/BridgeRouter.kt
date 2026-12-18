package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.github.artem123456789.postmanplugin.auth.AuthService.RestoreResult
import com.github.artem123456789.postmanplugin.http.OutgoingBody
import com.github.artem123456789.postmanplugin.http.OutgoingRequest
import com.github.artem123456789.postmanplugin.model.CollectionNode
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.PostmanNode
import com.github.artem123456789.postmanplugin.model.RequestAuth
import com.github.artem123456789.postmanplugin.model.RequestBody
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.github.artem123456789.postmanplugin.model.Variable
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.google.gson.JsonElement
import com.google.gson.JsonNull
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser

/**
 * Turns one bridge request (a JSON string from the page) into one JSON response string.
 * It blocks for as long as the backend call takes, so run it off the EDT.
 *
 * @param describe the user-facing message for an error (`userMessage()` in the IDE; tests pass a stub)
 */
class BridgeRouter(
    private val backend: PostmanBackend,
    private val describe: (Throwable) -> String,
) {
    private val gson = BridgeJson.gson

    fun dispatch(rawRequest: String): String {
        val request = try {
            parseRequest(rawRequest)
        } catch (e: Exception) {
            // Without an id the page cannot match a reply; it will time out instead.
            return errorResponse(null, BridgeException("Malformed bridge request: ${e.message}"))
        }
        return try {
            val result = handle(request.method, request.params)
            val response = JsonObject().apply {
                addProperty("id", request.id)
                addProperty("ok", true)
                add("result", if (result == null || result == Unit) JsonNull.INSTANCE else gson.toJsonTree(result))
            }
            gson.toJson(response)
        } catch (e: Exception) {
            errorResponse(request.id, e)
        }
    }

    /** Runs [method]; the result must be Gson-serializable (null for "no result"). */
    fun handle(method: String, params: JsonObject): Any? = when (method) {
        "auth.restore" -> restore()
        "auth.connect" -> backend.connect(params.string("apiKey")).toBridge()
        "auth.logout" -> backend.logout()

        "workspaces.list" -> backend.listWorkspaces()
        "workspaces.create" -> backend.createWorkspace(params.string("name"))

        "collections.list" -> backend.listCollections(params.node<WorkspaceNode>("workspace"))
        "collections.tree" -> backend.loadCollectionTree(params.node<CollectionNode>("collection"))
        "collections.create" -> backend.createCollection(params.node<WorkspaceNode>("workspace"), params.string("name"))

        "folders.create" -> backend.createFolder(
            params.string("collectionId"),
            params.optionalString("parentFolderId"),
            params.string("name"),
        )

        "requests.get" -> backend.getRequest(params.node<RequestNode>("request"))
        "requests.create" -> backend.createRequest(
            params.string("collectionId"),
            params.optionalString("folderId"),
            params.string("name"),
            params.string("method"),
            params.optionalString("url").orEmpty(),
        )
        "requests.update" -> backend.updateRequest(
            params.node<RequestNode>("request"),
            params.details("details"),
            params.boolean("includeBody"),
            params.optionalBoolean("includeAuth") ?: false,
        )
        "requests.inheritedAuth" -> backend.inheritedAuth(params.node<RequestNode>("request"))

        "collections.variables" -> backend.collectionVariables(params.string("collectionId"))

        "environments.list" -> backend.listEnvironments(params.node<WorkspaceNode>("workspace"))
        "environments.get" -> backend.getEnvironment(params.node<EnvironmentNode>("environment"))
        "environments.create" -> backend.createEnvironment(params.node<WorkspaceNode>("workspace"), params.string("name"))
        "environments.update" -> backend.updateEnvironment(
            params.node<EnvironmentNode>("environment"),
            params.environmentDetails("details"),
        )

        "http.send" -> backend.sendHttp(params.string("sendId"), params.outgoing("request"))
        "http.cancel" -> backend.cancelHttp(params.string("sendId"))

        "nodes.rename" -> backend.rename(params.node<PostmanNode>("node"), params.string("name"))
        "nodes.delete" -> backend.delete(params.node<PostmanNode>("node"))

        "ui.openUrl" -> {
            val url = params.string("url")
            if (!url.startsWith("https://") && !url.startsWith("http://")) throw BridgeException("Only http(s) links can be opened")
            backend.openUrl(url)
        }

        else -> throw BridgeException("Unknown method: $method")
    }

    private fun restore(): Map<String, Any?> = try {
        when (val result = backend.restoreSession()) {
            is RestoreResult.Restored -> mapOf("status" to "restored", "user" to result.user.toBridge())
            is RestoreResult.NoSavedKey -> mapOf("status" to "noSavedKey")
            is RestoreResult.Failed -> mapOf("status" to "failed", "error" to errorInfo(result.error))
        }
    } catch (e: PostmanApiException.Unauthorized) {
        mapOf("status" to "savedKeyRejected")
    }

    private fun errorResponse(id: Long?, error: Throwable): String {
        val response = JsonObject().apply {
            if (id != null) addProperty("id", id)
            addProperty("ok", false)
            add("error", gson.toJsonTree(errorInfo(error)))
        }
        return gson.toJson(response)
    }

    private fun errorInfo(error: Throwable) = BridgeErrorInfo(BridgeErrorCodes.of(error), describe(error))

    // ---- Parsing ----

    private fun parseRequest(raw: String): BridgeRequest {
        val obj = JsonParser.parseString(raw).asJsonObject
        val id = obj.get("id")?.takeIf { it.isJsonPrimitive }?.asLong ?: throw BridgeException("Missing id")
        val method = obj.get("method")?.takeIf { it.isJsonPrimitive }?.asString ?: throw BridgeException("Missing method")
        val params = obj.get("params")?.takeIf { it.isJsonObject }?.asJsonObject ?: JsonObject()
        return BridgeRequest(id, method, params)
    }

    private fun JsonObject.required(name: String): JsonElement =
        get(name)?.takeUnless { it.isJsonNull } ?: throw BridgeException("Missing parameter: $name")

    private fun JsonObject.string(name: String): String {
        val value = required(name)
        if (!value.isJsonPrimitive) throw BridgeException("Parameter $name must be a string")
        return value.asString
    }

    private fun JsonObject.optionalString(name: String): String? =
        get(name)?.takeUnless { it.isJsonNull }?.let { if (it.isJsonPrimitive) it.asString else null }

    private fun JsonObject.boolean(name: String): Boolean {
        val value = required(name)
        if (!value.isJsonPrimitive || !value.asJsonPrimitive.isBoolean) throw BridgeException("Parameter $name must be a boolean")
        return value.asBoolean
    }

    private fun JsonObject.optionalBoolean(name: String): Boolean? =
        get(name)?.takeUnless { it.isJsonNull }?.let { if (it.isJsonPrimitive && it.asJsonPrimitive.isBoolean) it.asBoolean else null }

    private inline fun <reified T : PostmanNode> JsonObject.node(name: String): T {
        val node = try {
            gson.fromJson(required(name), PostmanNode::class.java)
        } catch (e: JsonParseException) {
            throw BridgeException("Parameter $name is not a valid node: ${e.message}")
        }
        return node as? T ?: throw BridgeException("Parameter $name must be a ${T::class.simpleName}")
    }

    private inline fun <reified T> JsonObject.parse(name: String, what: String): T = try {
        gson.fromJson(required(name), T::class.java) ?: throw BridgeException("Parameter $name is not $what")
    } catch (e: JsonParseException) {
        throw BridgeException("Parameter $name is not $what: ${e.message}")
    } catch (e: IllegalStateException) {
        throw BridgeException("Parameter $name is not $what: ${e.message}")
    }

    private fun JsonObject.details(name: String): RequestDetails {
        val dto = parse<BridgeRequestDetailsIn>(name, "valid request details")
        val (requestName, method, url) = Triple(dto.name, dto.method, dto.url)
        if (requestName == null || method == null || url == null) throw BridgeException("Parameter $name is incomplete")
        val body = dto.body
        return RequestDetails(
            name = requestName,
            method = method,
            url = url,
            params = keyValues(dto.params),
            headers = keyValues(dto.headers),
            body = RequestBody(
                mode = body?.mode?.takeIf { it.isNotBlank() } ?: "none",
                raw = body?.raw.orEmpty(),
                language = body?.language?.takeIf { it.isNotBlank() } ?: "text",
                urlencoded = keyValues(body?.urlencoded),
                formdata = formFields(body?.formdata),
            ),
            auth = dto.auth?.let { a ->
                RequestAuth(a.type?.takeIf { it.isNotBlank() } ?: RequestAuth.INHERIT_TYPE, keyValues(a.params))
            } ?: RequestAuth.INHERIT,
        )
    }

    private fun JsonObject.environmentDetails(name: String): EnvironmentDetails {
        val dto = parse<BridgeEnvironmentDetailsIn>(name, "valid environment details")
        val envName = dto.name ?: throw BridgeException("Parameter $name is incomplete")
        return EnvironmentDetails(
            name = envName,
            values = dto.values.orEmpty().mapNotNull { v ->
                v?.key?.let { Variable(it, v.value.orEmpty(), v.enabled != false, v.secret == true) }
            },
        )
    }

    private fun JsonObject.outgoing(name: String): OutgoingRequest {
        val dto = parse<BridgeOutgoingRequestIn>(name, "a valid request")
        val (method, url) = dto.method to dto.url
        if (method == null || url == null) throw BridgeException("Parameter $name is incomplete")
        val body = dto.body
        return OutgoingRequest(
            method = method,
            url = url,
            headers = keyValues(dto.headers),
            body = OutgoingBody(
                mode = body?.mode?.takeIf { it.isNotBlank() } ?: "none",
                raw = body?.raw.orEmpty(),
                language = body?.language?.takeIf { it.isNotBlank() } ?: "text",
                fields = formFields(body?.fields),
            ),
            timeoutSeconds = dto.timeoutSeconds,
        )
    }

    /** Rows without a key are dropped; `enabled` defaults to true. */
    private fun keyValues(rows: List<BridgeKeyValueIn?>?): List<KeyValue> =
        rows.orEmpty().mapNotNull { row -> row?.key?.let { KeyValue(it, row.value.orEmpty(), row.enabled != false) } }

    private fun formFields(rows: List<BridgeFormFieldIn?>?): List<FormField> =
        rows.orEmpty().mapNotNull { row ->
            row?.key?.let {
                FormField(it, row.value.orEmpty(), row.enabled != false, row.type?.takeIf { t -> t.isNotBlank() } ?: "text", row.src)
            }
        }

    private fun UserDto.toBridge() = BridgeUser(displayName, username, email)
}
