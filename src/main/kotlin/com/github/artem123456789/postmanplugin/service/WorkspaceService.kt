package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.WorkspaceDto
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.model.CollectionMapper
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service

/** Workspaces ("namespaces"). All methods block: call them off the EDT. */
@Service(Service.Level.APP)
class WorkspaceService {

    private val auth get() = service<AuthService>()

    fun list(): List<WorkspaceNode> =
        auth.withApi { it.listWorkspaces() }
            .mapNotNull { it.toNode() }
            .sortedBy { it.name.lowercase() }

    fun create(name: String): WorkspaceNode =
        auth.withApi { it.createWorkspace(name) }.copy(name = name).toNode()
            ?: throw PostmanApiException.Http(200, "Created workspace has no id")

    fun rename(workspace: WorkspaceNode, name: String) {
        auth.withApi { it.renameWorkspace(workspace.id, name) }
    }

    /** Deletes the workspace. Collections that live only in it are deleted too. */
    fun delete(workspace: WorkspaceNode) {
        auth.withApi { it.deleteWorkspace(workspace.id) }
    }

    private fun WorkspaceDto.toNode(): WorkspaceNode? {
        val id = id ?: return null
        return WorkspaceNode(id, name?.takeIf { it.isNotBlank() } ?: CollectionMapper.UNNAMED, type)
    }
}
