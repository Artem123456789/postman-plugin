package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.model.CollectionMapper
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service

/** Requests inside a collection or folder. All methods block: call them off the EDT. */
@Service(Service.Level.APP)
class RequestService {

    private val auth get() = service<AuthService>()

    fun get(request: RequestNode): RequestDetails =
        RequestMapper.toDetails(auth.withApi { it.getRequest(request.collectionId, request.id) }, request)

    /** Creates a request at the collection's top level, or inside [folderId]. */
    fun create(collectionId: String, folderId: String?, name: String, method: String, url: String): RequestNode {
        val created = auth.withApi {
            it.createRequest(collectionId, folderId, RequestModelDto(name = name, method = method, url = url))
        }
        val id = created.id ?: throw PostmanApiException.Http(200, "Created request has no id")
        return RequestNode(id, name.ifBlank { CollectionMapper.UNNAMED }, method, url, collectionId)
    }

    /** Saves the request. The body is sent only when [includeBody] is set (see [RequestMapper.toChanges]). */
    fun update(request: RequestNode, details: RequestDetails, includeBody: Boolean): RequestNode {
        val changes = RequestMapper.toChanges(details, includeBody)
        auth.withApi { it.updateRequest(request.collectionId, request.id, changes.dto, changes.clear) }
        return request.copy(name = details.name, method = details.method, url = details.url)
    }

    fun rename(request: RequestNode, name: String) {
        auth.withApi { it.updateRequest(request.collectionId, request.id, RequestModelDto(name = name)) }
    }

    fun delete(request: RequestNode) {
        auth.withApi { it.deleteRequest(request.collectionId, request.id) }
    }
}
