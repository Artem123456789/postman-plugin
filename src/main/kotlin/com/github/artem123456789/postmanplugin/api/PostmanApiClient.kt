package com.github.artem123456789.postmanplugin.api

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailResponse
import com.github.artem123456789.postmanplugin.api.dto.CollectionSummaryDto
import com.github.artem123456789.postmanplugin.api.dto.CollectionSummaryResponse
import com.github.artem123456789.postmanplugin.api.dto.CollectionsResponse
import com.github.artem123456789.postmanplugin.api.dto.CreateCollectionRequest
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentBody
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentRequest
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentResponse
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentSummaryDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentSummaryResponse
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentValueDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentsResponse
import com.github.artem123456789.postmanplugin.api.dto.ErrorResponse
import com.github.artem123456789.postmanplugin.api.dto.FolderBody
import com.github.artem123456789.postmanplugin.api.dto.FolderDto
import com.github.artem123456789.postmanplugin.api.dto.FolderResponse
import com.github.artem123456789.postmanplugin.api.dto.MeResponse
import com.github.artem123456789.postmanplugin.api.dto.NewCollectionDto
import com.github.artem123456789.postmanplugin.api.dto.NewCollectionInfo
import com.github.artem123456789.postmanplugin.api.dto.PatchCollectionDto
import com.github.artem123456789.postmanplugin.api.dto.PatchCollectionInfo
import com.github.artem123456789.postmanplugin.api.dto.PatchCollectionRequest
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.github.artem123456789.postmanplugin.api.dto.RequestModelResponse
import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.github.artem123456789.postmanplugin.api.dto.WorkspaceBody
import com.github.artem123456789.postmanplugin.api.dto.WorkspaceDto
import com.github.artem123456789.postmanplugin.api.dto.WorkspaceRequest
import com.github.artem123456789.postmanplugin.api.dto.WorkspaceResponse
import com.github.artem123456789.postmanplugin.api.dto.WorkspacesResponse
import com.google.gson.Gson
import com.google.gson.JsonElement
import com.google.gson.JsonNull
import com.google.gson.JsonParseException
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpRequest.BodyPublishers
import java.net.http.HttpResponse
import java.net.http.HttpResponse.BodyHandlers
import java.nio.charset.StandardCharsets
import java.time.Duration

/**
 * Blocking client for the Postman REST API (https://api.getpostman.com), authenticated with
 * an API key in the `X-Api-Key` header. Call it off the EDT.
 *
 * It has no IntelliJ dependencies, so it can be unit-tested against a local HTTP server.
 */
class PostmanApiClient(
    private val apiKey: String,
    private val baseUrl: String = DEFAULT_BASE_URL,
    private val httpClient: HttpClient = defaultHttpClient(),
) {

    // ---- Account ----

    fun me(): UserDto =
        get<MeResponse>("/me").user ?: throw PostmanApiException.Http(200, "Response has no user")

    // ---- Workspaces ----

    fun listWorkspaces(): List<WorkspaceDto> =
        get<WorkspacesResponse>("/workspaces").workspaces.orEmpty()

    fun createWorkspace(name: String, type: String = "personal", description: String? = null): WorkspaceDto =
        send<WorkspaceResponse>("POST", "/workspaces", WorkspaceRequest(WorkspaceBody(name, type, description)))
            .workspace ?: throw PostmanApiException.Http(200, "Response has no workspace")

    fun renameWorkspace(workspaceId: String, name: String) {
        send<WorkspaceResponse>("PUT", "/workspaces/${seg(workspaceId)}", WorkspaceRequest(WorkspaceBody(name = name)))
    }

    fun deleteWorkspace(workspaceId: String) {
        sendIgnoringBody("DELETE", "/workspaces/${seg(workspaceId)}")
    }

    // ---- Collections ----

    fun listCollections(workspaceId: String): List<CollectionSummaryDto> =
        get<CollectionsResponse>("/collections?workspace=${seg(workspaceId)}").collections.orEmpty()

    /** The full collection with all folders and requests. Accepts the collection id or uid. */
    fun getCollection(collectionUid: String): CollectionDetailDto =
        get<CollectionDetailResponse>("/collections/${seg(collectionUid)}").collection
            ?: throw PostmanApiException.Http(200, "Response has no collection")

    fun createCollection(workspaceId: String, name: String): CollectionSummaryDto =
        send<CollectionSummaryResponse>(
            "POST",
            "/collections?workspace=${seg(workspaceId)}",
            CreateCollectionRequest(NewCollectionDto(NewCollectionInfo(name))),
        ).collection ?: throw PostmanApiException.Http(200, "Response has no collection")

    /** Uses PATCH, so the collection's items are left as they are. */
    fun renameCollection(collectionId: String, name: String) {
        sendIgnoringBody(
            "PATCH",
            "/collections/${seg(collectionId)}",
            PatchCollectionRequest(PatchCollectionDto(PatchCollectionInfo(name))),
        )
    }

    fun deleteCollection(collectionId: String) {
        sendIgnoringBody("DELETE", "/collections/${seg(collectionId)}")
    }

    // ---- Folders ----

    fun createFolder(collectionId: String, name: String, parentFolderId: String? = null): FolderDto =
        send<FolderResponse>(
            "POST",
            "/collections/${seg(collectionId)}/folders",
            FolderBody(name = name, folder = parentFolderId),
        ).data ?: throw PostmanApiException.Http(200, "Response has no folder")

    fun renameFolder(collectionId: String, folderId: String, name: String) {
        sendIgnoringBody("PUT", "/collections/${seg(collectionId)}/folders/${seg(folderId)}", FolderBody(name = name))
    }

    fun deleteFolder(collectionId: String, folderId: String) {
        sendIgnoringBody("DELETE", "/collections/${seg(collectionId)}/folders/${seg(folderId)}")
    }

    // ---- Requests ----

    fun getRequest(collectionId: String, requestId: String): RequestModelDto =
        get<RequestModelResponse>("/collections/${seg(collectionId)}/requests/${seg(requestId)}").data
            ?: throw PostmanApiException.Http(200, "Response has no request")

    fun createRequest(collectionId: String, folderId: String?, request: RequestModelDto): RequestModelDto {
        val query = folderId?.let { "?folder=${seg(it)}" }.orEmpty()
        return send<RequestModelResponse>("POST", "/collections/${seg(collectionId)}/requests$query", request).data
            ?: throw PostmanApiException.Http(200, "Response has no request")
    }

    /**
     * Only the non-null fields of [changes] are updated. The fields named in [clear] are sent as an
     * explicit `null` (Gson otherwise leaves nulls out).
     */
    fun updateRequest(collectionId: String, requestId: String, changes: RequestModelDto, clear: Set<String> = emptySet()) {
        val body: Any = if (clear.isEmpty()) {
            changes
        } else {
            gson.toJsonTree(changes).asJsonObject.apply { clear.forEach { add(it, JsonNull.INSTANCE) } }
        }
        sendIgnoringBody("PUT", "/collections/${seg(collectionId)}/requests/${seg(requestId)}", body)
    }

    fun deleteRequest(collectionId: String, requestId: String) {
        sendIgnoringBody("DELETE", "/collections/${seg(collectionId)}/requests/${seg(requestId)}")
    }

    // ---- Environments (paths take the uid, like collections) ----

    fun listEnvironments(workspaceId: String): List<EnvironmentSummaryDto> =
        get<EnvironmentsResponse>("/environments?workspace=${seg(workspaceId)}").environments.orEmpty()

    fun getEnvironment(environmentUid: String): EnvironmentDto =
        get<EnvironmentResponse>("/environments/${seg(environmentUid)}").environment
            ?: throw PostmanApiException.Http(200, "Response has no environment")

    fun createEnvironment(workspaceId: String, name: String, values: List<EnvironmentValueDto> = emptyList()): EnvironmentSummaryDto =
        send<EnvironmentSummaryResponse>(
            "POST",
            "/environments?workspace=${seg(workspaceId)}",
            EnvironmentRequest(EnvironmentBody(name, values)),
        ).environment ?: throw PostmanApiException.Http(200, "Response has no environment")

    /** Replaces the name and all the values. */
    fun updateEnvironment(environmentUid: String, name: String, values: List<EnvironmentValueDto>) {
        sendIgnoringBody("PUT", "/environments/${seg(environmentUid)}", EnvironmentRequest(EnvironmentBody(name, values)))
    }

    fun deleteEnvironment(environmentUid: String) {
        sendIgnoringBody("DELETE", "/environments/${seg(environmentUid)}")
    }

    // ---- Transport ----

    private inline fun <reified T> get(path: String): T = send("GET", path)

    private inline fun <reified T> send(method: String, path: String, body: Any? = null): T {
        val response = execute(method, path, body)
        return try {
            gson.fromJson(response.body(), T::class.java)
                ?: throw PostmanApiException.Http(response.statusCode(), "Empty response body")
        } catch (e: JsonParseException) {
            throw PostmanApiException.Http(response.statusCode(), "Unexpected response: ${e.message}")
        }
    }

    private fun sendIgnoringBody(method: String, path: String, body: Any? = null) {
        execute(method, path, body)
    }

    private fun execute(method: String, path: String, body: Any?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + path))
            .timeout(REQUEST_TIMEOUT)
            .header("X-Api-Key", apiKey)
            .header("Accept", "application/json")
        val publisher = if (body == null) {
            BodyPublishers.noBody()
        } else {
            builder.header("Content-Type", "application/json")
            // A JsonElement is written as-is, explicit nulls included (JsonElement.toString keeps them).
            val json = if (body is JsonElement) body.toString() else gson.toJson(body)
            BodyPublishers.ofString(json, StandardCharsets.UTF_8)
        }
        builder.method(method, publisher)

        val response = try {
            httpClient.send(builder.build(), BodyHandlers.ofString(StandardCharsets.UTF_8))
        } catch (e: IOException) {
            throw PostmanApiException.Network(e)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw PostmanApiException.Network(e)
        }
        if (response.statusCode() !in 200..299) throw toException(response)
        return response
    }

    private fun toException(response: HttpResponse<String>): PostmanApiException {
        val message = try {
            gson.fromJson(response.body(), ErrorResponse::class.java)?.error?.message
        } catch (e: JsonParseException) {
            null
        } ?: response.body()?.take(200)?.takeIf { it.isNotBlank() }

        return when (val status = response.statusCode()) {
            401 -> PostmanApiException.Unauthorized(message)
            403 -> PostmanApiException.Forbidden(message)
            404 -> PostmanApiException.NotFound(message)
            429 -> PostmanApiException.RateLimited(retryAfterSeconds(response), message)
            else -> PostmanApiException.Http(status, message)
        }
    }

    private fun retryAfterSeconds(response: HttpResponse<String>): Long? =
        sequenceOf("Retry-After", "RateLimit-Reset", "X-RateLimit-RetryAfter")
            .mapNotNull { response.headers().firstValue(it).orElse(null)?.trim()?.toLongOrNull() }
            .firstOrNull()

    companion object {
        const val DEFAULT_BASE_URL = "https://api.getpostman.com"

        private val REQUEST_TIMEOUT: Duration = Duration.ofSeconds(30)

        internal val gson = Gson()

        fun defaultHttpClient(): HttpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build()

        /** Encodes one path segment or query value. */
        private fun seg(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)
    }
}
