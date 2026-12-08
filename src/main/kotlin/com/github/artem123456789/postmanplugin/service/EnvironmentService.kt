package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.auth.AuthService
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service

/** Environments of a workspace. All methods block: call them off the EDT. */
@Service(Service.Level.APP)
class EnvironmentService {

    private val auth get() = service<AuthService>()

    fun list(workspace: WorkspaceNode): List<EnvironmentNode> =
        auth.withApi { it.listEnvironments(workspace.id) }
            .mapNotNull { EnvironmentMapper.toNode(it, workspace.id) }
            .sortedBy { it.name.lowercase() }

    fun get(environment: EnvironmentNode): EnvironmentDetails =
        EnvironmentMapper.toDetails(auth.withApi { it.getEnvironment(environment.uid) }, environment)

    fun create(workspace: WorkspaceNode, name: String): EnvironmentNode =
        auth.withApi { it.createEnvironment(workspace.id, name) }.copy(name = name)
            .let { EnvironmentMapper.toNode(it, workspace.id) }
            ?: throw PostmanApiException.Http(200, "Created environment has no id")

    /** Saves the name and replaces all the variables. */
    fun update(environment: EnvironmentNode, details: EnvironmentDetails): EnvironmentNode {
        auth.withApi { it.updateEnvironment(environment.uid, details.name, EnvironmentMapper.toValues(details.values)) }
        return environment.copy(name = details.name)
    }

    /** A PUT replaces the values too, so the current ones are read first and sent back unchanged. */
    fun rename(environment: EnvironmentNode, name: String) {
        auth.withApi { api ->
            val current = api.getEnvironment(environment.uid)
            api.updateEnvironment(environment.uid, name, current.values.orEmpty())
        }
    }

    fun delete(environment: EnvironmentNode) {
        auth.withApi { it.deleteEnvironment(environment.uid) }
    }
}
