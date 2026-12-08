package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentSummaryDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentValueDto
import com.github.artem123456789.postmanplugin.model.CollectionMapper
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.Variable

/** Maps environments and collection variables between the Postman API and the model. */
object EnvironmentMapper {

    fun toNode(dto: EnvironmentSummaryDto, workspaceId: String): EnvironmentNode? {
        val id = dto.id ?: dto.uid?.substringAfter('-', "")?.takeIf { it.isNotEmpty() } ?: return null
        return EnvironmentNode(
            id = id,
            uid = dto.uid ?: id,
            name = dto.name?.takeIf { it.isNotBlank() } ?: CollectionMapper.UNNAMED,
            workspaceId = workspaceId,
        )
    }

    fun toDetails(dto: EnvironmentDto, environment: EnvironmentNode) = EnvironmentDetails(
        name = dto.name?.takeIf { it.isNotBlank() } ?: environment.name,
        values = dto.values.orEmpty().mapNotNull { v ->
            v.key?.let { Variable(it, v.value.orEmpty(), v.enabled != false, v.type == "secret") }
        },
    )

    fun toValues(values: List<Variable>): List<EnvironmentValueDto> = values.map {
        EnvironmentValueDto(key = it.key, value = it.value, enabled = it.enabled, type = if (it.secret) "secret" else "default")
    }

    fun collectionVariables(detail: CollectionDetailDto): List<KeyValue> =
        detail.variable.orEmpty().mapNotNull { v -> v.key?.let { KeyValue(it, v.value.orEmpty(), v.disabled != true) } }
}
