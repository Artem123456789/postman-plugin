package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.http.HttpExecutorService
import com.github.artem123456789.postmanplugin.http.HttpResult
import com.github.artem123456789.postmanplugin.http.OutgoingRequest
import com.github.artem123456789.postmanplugin.model.CollectionNode
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.FolderNode
import com.github.artem123456789.postmanplugin.model.InheritedAuth
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.PostmanNode
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.github.artem123456789.postmanplugin.model.TreeItem
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.github.artem123456789.postmanplugin.service.CollectionService
import com.github.artem123456789.postmanplugin.service.EnvironmentService
import com.github.artem123456789.postmanplugin.service.FolderService
import com.github.artem123456789.postmanplugin.service.RequestService
import com.github.artem123456789.postmanplugin.service.WorkspaceService
import com.intellij.ide.BrowserUtil
import com.intellij.openapi.components.service

/** What the web UI can ask for. [BridgeRouter] maps bridge methods onto it; tests supply a fake. */
interface PostmanBackend {
    fun restoreSession(): AuthService.RestoreResult
    fun connect(apiKey: String): UserDto
    fun logout()

    fun listWorkspaces(): List<WorkspaceNode>
    fun createWorkspace(name: String): WorkspaceNode
    fun listCollections(workspace: WorkspaceNode): List<CollectionNode>
    fun loadCollectionTree(collection: CollectionNode): List<TreeItem>
    fun createCollection(workspace: WorkspaceNode, name: String): CollectionNode
    fun createFolder(collectionId: String, parentFolderId: String?, name: String): FolderNode
    fun getRequest(request: RequestNode): RequestDetails
    fun createRequest(collectionId: String, folderId: String?, name: String, method: String, url: String): RequestNode
    fun updateRequest(request: RequestNode, details: RequestDetails, includeBody: Boolean, includeAuth: Boolean): RequestNode
    fun inheritedAuth(request: RequestNode): InheritedAuth
    fun collectionVariables(collectionId: String): List<KeyValue>

    fun listEnvironments(workspace: WorkspaceNode): List<EnvironmentNode>
    fun getEnvironment(environment: EnvironmentNode): EnvironmentDetails
    fun createEnvironment(workspace: WorkspaceNode, name: String): EnvironmentNode
    fun updateEnvironment(environment: EnvironmentNode, details: EnvironmentDetails): EnvironmentNode

    /** Sends the user's request (blocks until the response is read); [sendId] lets [cancelHttp] abort it. */
    fun sendHttp(sendId: String, request: OutgoingRequest): HttpResult
    fun cancelHttp(sendId: String)

    /** Renames any node. */
    fun rename(node: PostmanNode, name: String)

    /** Deletes any node, with everything inside it. */
    fun delete(node: PostmanNode)

    fun openUrl(url: String)
}

/** The real backend: the plugin's application services. Every method blocks; call off the EDT. */
class ServicesBackend : PostmanBackend {
    private val auth get() = service<AuthService>()
    private val workspaces get() = service<WorkspaceService>()
    private val collections get() = service<CollectionService>()
    private val folders get() = service<FolderService>()
    private val requests get() = service<RequestService>()
    private val environments get() = service<EnvironmentService>()
    private val http get() = service<HttpExecutorService>()

    override fun restoreSession() = auth.restoreSession()
    override fun connect(apiKey: String) = auth.connect(apiKey)
    override fun logout() = auth.logout()

    override fun listWorkspaces() = workspaces.list()
    override fun createWorkspace(name: String) = workspaces.create(name)
    override fun listCollections(workspace: WorkspaceNode) = collections.list(workspace)
    override fun loadCollectionTree(collection: CollectionNode) = collections.loadTree(collection)
    override fun createCollection(workspace: WorkspaceNode, name: String) = collections.create(workspace, name)
    override fun createFolder(collectionId: String, parentFolderId: String?, name: String) =
        folders.create(collectionId, name, parentFolderId)
    override fun getRequest(request: RequestNode) = requests.get(request)
    override fun createRequest(collectionId: String, folderId: String?, name: String, method: String, url: String) =
        requests.create(collectionId, folderId, name, method, url)
    override fun updateRequest(request: RequestNode, details: RequestDetails, includeBody: Boolean, includeAuth: Boolean) =
        requests.update(request, details, includeBody, includeAuth)
    override fun inheritedAuth(request: RequestNode) = requests.inheritedAuth(request)
    override fun collectionVariables(collectionId: String) = collections.variables(collectionId)

    override fun listEnvironments(workspace: WorkspaceNode) = environments.list(workspace)
    override fun getEnvironment(environment: EnvironmentNode) = environments.get(environment)
    override fun createEnvironment(workspace: WorkspaceNode, name: String) = environments.create(workspace, name)
    override fun updateEnvironment(environment: EnvironmentNode, details: EnvironmentDetails) =
        environments.update(environment, details)

    override fun sendHttp(sendId: String, request: OutgoingRequest) = http.send(sendId, request)
    override fun cancelHttp(sendId: String) = http.cancel(sendId)

    override fun rename(node: PostmanNode, name: String) = when (node) {
        is WorkspaceNode -> workspaces.rename(node, name)
        is CollectionNode -> collections.rename(node, name)
        is FolderNode -> folders.rename(node, name)
        is RequestNode -> requests.rename(node, name)
        is EnvironmentNode -> environments.rename(node, name)
    }

    override fun delete(node: PostmanNode) = when (node) {
        is WorkspaceNode -> workspaces.delete(node)
        is CollectionNode -> collections.delete(node)
        is FolderNode -> folders.delete(node)
        is RequestNode -> requests.delete(node)
        is EnvironmentNode -> environments.delete(node)
    }

    override fun openUrl(url: String) = BrowserUtil.browse(url)
}
