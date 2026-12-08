package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.CollectionSummaryDto
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.model.CollectionMapper
import com.github.artem123456789.postmanplugin.model.CollectionNode
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.TreeItem
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service

/** Collections of a workspace. All methods block: call them off the EDT. */
@Service(Service.Level.APP)
class CollectionService {

    private val auth get() = service<AuthService>()

    fun list(workspace: WorkspaceNode): List<CollectionNode> =
        auth.withApi { it.listCollections(workspace.id) }
            .mapNotNull { it.toNode(workspace.id) }
            .sortedBy { it.name.lowercase() }

    /** Loads the full collection and returns its folders and requests, in Postman's order. */
    fun loadTree(collection: CollectionNode): List<TreeItem> {
        val detail = auth.withApi { it.getCollection(collection.uid) }
        return CollectionMapper.toTree(collection, detail)
    }

    /** The collection's own variables. Accepts the collection id. */
    fun variables(collectionId: String): List<KeyValue> =
        EnvironmentMapper.collectionVariables(auth.withApi { it.getCollection(collectionId) })

    fun create(workspace: WorkspaceNode, name: String): CollectionNode =
        auth.withApi { it.createCollection(workspace.id, name) }.copy(name = name).toNode(workspace.id)
            ?: throw PostmanApiException.Http(200, "Created collection has no id")

    fun rename(collection: CollectionNode, name: String) {
        auth.withApi { it.renameCollection(collection.id, name) }
    }

    fun delete(collection: CollectionNode) {
        auth.withApi { it.deleteCollection(collection.id) }
    }

    private fun CollectionSummaryDto.toNode(workspaceId: String): CollectionNode? {
        val id = id ?: return null
        return CollectionNode(
            id = id,
            uid = uid ?: id,
            name = name?.takeIf { it.isNotBlank() } ?: CollectionMapper.UNNAMED,
            workspaceId = workspaceId,
        )
    }
}
