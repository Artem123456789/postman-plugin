package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.DataOptionsDto
import com.github.artem123456789.postmanplugin.api.dto.FormDataDto
import com.github.artem123456789.postmanplugin.api.dto.HeaderDto
import com.github.artem123456789.postmanplugin.api.dto.QueryParamDto
import com.github.artem123456789.postmanplugin.api.dto.RawOptionsDto
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.RequestBody
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.google.gson.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RequestMapperTest {

    private val node = RequestNode("r1", "List", "GET", "https://x", "c1")

    private fun details(body: RequestBody = RequestBody.NONE) = RequestDetails(
        name = "List",
        method = "GET",
        url = "https://x?a=1",
        params = listOf(KeyValue("a", "1"), KeyValue("b", "2", enabled = false)),
        headers = listOf(KeyValue("Accept", "*/*"), KeyValue("X-Off", "1", enabled = false)),
        body = body,
    )

    @Test
    fun `toDetails keeps disabled params and headers`() {
        val dto = RequestModelDto(
            name = "List",
            method = "get",
            url = "https://x?a=1",
            queryParams = listOf(QueryParamDto("a", "1"), QueryParamDto("b", "2", enabled = false), QueryParamDto(null, "x")),
            headerData = listOf(HeaderDto("Accept", "*/*"), HeaderDto("X-Off", "1", enabled = false)),
        )

        val result = RequestMapper.toDetails(dto, node)

        assertEquals(details(), result)
    }

    @Test
    fun `toDetails reads each body mode`() {
        val raw = RequestMapper.toDetails(
            RequestModelDto(dataMode = "raw", rawModeData = "{}", dataOptions = DataOptionsDto(RawOptionsDto("json"))),
            node,
        ).body
        assertEquals(RequestBody("raw", raw = "{}", language = "json"), raw)

        val urlencoded = RequestMapper.toDetails(
            RequestModelDto(dataMode = "urlencoded", data = listOf(FormDataDto("a", "1", "text"), FormDataDto("b", "2", enabled = false))),
            node,
        ).body
        assertEquals(listOf(KeyValue("a", "1"), KeyValue("b", "2", false)), urlencoded.urlencoded)

        val src = JsonPrimitive("/tmp/a.png")
        val formdata = RequestMapper.toDetails(
            RequestModelDto(dataMode = "formdata", data = listOf(FormDataDto("f", null, "file", src))),
            node,
        ).body
        assertEquals(listOf(FormField("f", "", true, "file", src)), formdata.formdata)

        assertEquals(RequestBody.NONE, RequestMapper.toDetails(RequestModelDto(dataMode = null), node).body)
        assertTrue(!RequestMapper.toDetails(RequestModelDto(dataMode = "graphql"), node).body.isEditable)
    }

    @Test
    fun `toChanges sends the enabled flags and comments out disabled header lines`() {
        val changes = RequestMapper.toChanges(details(), includeBody = false)

        assertEquals(listOf(true, false), changes.dto.queryParams!!.map { it.enabled })
        assertEquals(listOf(true, false), changes.dto.headerData!!.map { it.enabled })
        assertEquals("Accept: */*\n// X-Off: 1\n", changes.dto.headers)
        assertNull("no body without includeBody", changes.dto.dataMode)
        assertTrue(changes.clear.isEmpty())
    }

    @Test
    fun `toChanges sends the body of each mode`() {
        val raw = RequestMapper.toChanges(details(RequestBody("raw", raw = "<a/>", language = "xml")), true).dto
        assertEquals("raw", raw.dataMode)
        assertEquals("<a/>", raw.rawModeData)
        assertEquals("xml", raw.dataOptions?.raw?.language)

        val urlencoded = RequestMapper.toChanges(details(RequestBody("urlencoded", urlencoded = listOf(KeyValue("a", "1", false)))), true).dto
        assertEquals("urlencoded", urlencoded.dataMode)
        assertEquals(listOf(FormDataDto("a", "1", "text", enabled = false)), urlencoded.data)

        val src = JsonPrimitive("/tmp/a.png")
        val formdata = RequestMapper.toChanges(
            details(RequestBody("formdata", formdata = listOf(FormField("t", "v"), FormField("f", "", type = "file", src = src)))),
            true,
        ).dto
        assertEquals(listOf(FormDataDto("t", "v", "text", enabled = true), FormDataDto("f", null, "file", src, enabled = true)), formdata.data)
    }

    @Test
    fun `toChanges clears the body mode for none and leaves unsupported modes alone`() {
        val none = RequestMapper.toChanges(details(RequestBody.NONE), true)
        assertEquals(setOf("dataMode", "rawModeData"), none.clear)

        val graphql = RequestMapper.toChanges(details(RequestBody("graphql")), true)
        assertNull(graphql.dto.dataMode)
        assertNull(graphql.dto.data)
        assertTrue(graphql.clear.isEmpty())
    }
}
