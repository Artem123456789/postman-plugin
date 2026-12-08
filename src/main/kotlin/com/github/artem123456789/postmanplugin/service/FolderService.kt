package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.model.FolderNode
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service

/** Folders inside a collection. All methods block: call them off the EDT. */
@Service(Service.Level.APP)
class FolderService {

    private val auth get() = service<AuthService>()

    /** Creates a folder at the collection's top level, or inside [parentFolderId]. */
    fun create(collectionId: String, name: String, parentFolderId: String?): FolderNode {
        val created = auth.withApi { it.createFolder(collectionId, name, parentFolderId) }
        val id = created.id ?: throw PostmanApiException.Http(200, "Created folder has no id")
        return FolderNode(id, name, collectionId)
    }

    fun rename(folder: FolderNode, name: String) {
        auth.withApi { it.renameFolder(folder.collectionId, folder.id, name) }
    }

    /** Deletes the folder with everything inside it. */
    fun delete(folder: FolderNode) {
        auth.withApi { it.deleteFolder(folder.collectionId, folder.id) }
    }
}
