package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.CollectionVariableDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentSummaryDto
import com.github.artem123456789.postmanplugin.api.dto.EnvironmentValueDto
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.Variable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class EnvironmentMapperTest {

    @Test
    fun `toNode falls back to the id inside the uid`() {
        assertEquals(EnvironmentNode("e1", "7-e1", "Local", "w1"), EnvironmentMapper.toNode(EnvironmentSummaryDto(uid = "7-e1", name = "Local"), "w1"))
        assertNull(EnvironmentMapper.toNode(EnvironmentSummaryDto(name = "x"), "w1"))
    }

    @Test
    fun `values round-trip with enabled and secret`() {
        val env = EnvironmentNode("e1", "7-e1", "Local", "w1")
        val dto = EnvironmentDto(
            name = "Local",
            values = listOf(
                EnvironmentValueDto("baseUrl", "http://x", null, "default"),
                EnvironmentValueDto("token", "s", false, "secret"),
                EnvironmentValueDto(null, "dropped"),
            ),
        )

        val details = EnvironmentMapper.toDetails(dto, env)

        assertEquals(EnvironmentDetails("Local", listOf(Variable("baseUrl", "http://x"), Variable("token", "s", false, true))), details)
        assertEquals(
            listOf(EnvironmentValueDto("baseUrl", "http://x", true, "default"), EnvironmentValueDto("token", "s", false, "secret")),
            EnvironmentMapper.toValues(details.values),
        )
    }

    @Test
    fun `collection variables keep the disabled flag`() {
        val detail = CollectionDetailDto(variable = listOf(CollectionVariableDto("baseUrl", "http://x"), CollectionVariableDto("off", "1", true)))

        assertEquals(listOf(KeyValue("baseUrl", "http://x"), KeyValue("off", "1", false)), EnvironmentMapper.collectionVariables(detail))
    }
}
