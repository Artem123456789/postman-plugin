package com.github.artem123456789.postmanplugin.api.dto

/** An entry of `GET /environments?workspace={id}`; also the reply to a create or update. */
data class EnvironmentSummaryDto(
    val id: String? = null,
    val uid: String? = null,
    val name: String? = null,
    val owner: String? = null,
    val updatedAt: String? = null,
)

data class EnvironmentsResponse(val environments: List<EnvironmentSummaryDto>? = null)

data class EnvironmentSummaryResponse(val environment: EnvironmentSummaryDto? = null)

/** `GET /environments/{uid}`: the environment with its variables. */
data class EnvironmentDto(
    val id: String? = null,
    val uid: String? = null,
    val name: String? = null,
    val values: List<EnvironmentValueDto>? = null,
)

/** `type` is `default` or `secret`. */
data class EnvironmentValueDto(
    val key: String? = null,
    val value: String? = null,
    val enabled: Boolean? = null,
    val type: String? = null,
)

data class EnvironmentResponse(val environment: EnvironmentDto? = null)

/** Body of `POST /environments` and `PUT /environments/{uid}`. A PUT replaces all the values. */
data class EnvironmentRequest(val environment: EnvironmentBody)

data class EnvironmentBody(val name: String, val values: List<EnvironmentValueDto>)
