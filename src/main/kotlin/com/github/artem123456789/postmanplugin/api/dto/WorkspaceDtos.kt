package com.github.artem123456789.postmanplugin.api.dto

data class WorkspaceDto(
    val id: String? = null,
    val name: String? = null,
    /** `personal`, `team`, `private`, `public` or `partner`. */
    val type: String? = null,
    val visibility: String? = null,
    val description: String? = null,
)

/** `GET /workspaces` */
data class WorkspacesResponse(val workspaces: List<WorkspaceDto>? = null)

/** `GET|POST|PUT /workspaces[/{id}]` */
data class WorkspaceResponse(val workspace: WorkspaceDto? = null)

/** Body of `POST /workspaces` and `PUT /workspaces/{id}`. */
data class WorkspaceRequest(val workspace: WorkspaceBody)

data class WorkspaceBody(
    val name: String? = null,
    val type: String? = null,
    val description: String? = null,
)
