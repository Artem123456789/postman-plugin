package com.github.artem123456789.postmanplugin.service

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailDto
import com.github.artem123456789.postmanplugin.api.dto.CollectionInfoDto
import com.github.artem123456789.postmanplugin.api.dto.ItemDto
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.github.artem123456789.postmanplugin.model.InheritedAuth
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.RequestAuth
import com.github.artem123456789.postmanplugin.model.RequestBody
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.google.gson.JsonNull
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AuthMapperTest {

    private fun json(text: String) = JsonParser.parseString(text)

    @Test
    fun `fromJson reads the settings of the type`() {
        val auth = AuthMapper.fromJson(json("""{"type": "bearer", "bearer": [{"key": "token", "value": "{{t}}", "type": "string"}]}"""))
        assertEquals(RequestAuth("bearer", listOf(KeyValue("token", "{{t}}"))), auth)
    }

    @Test
    fun `fromJson accepts object settings and non-string values`() {
        val auth = AuthMapper.fromJson(json("""{"type": "basic", "basic": {"username": "u", "showPassword": false}}"""))
        assertEquals(RequestAuth("basic", listOf(KeyValue("username", "u"), KeyValue("showPassword", "false"))), auth)
    }

    @Test
    fun `missing or null auth is inherited`() {
        assertEquals(RequestAuth.INHERIT, AuthMapper.fromJson(null))
        assertEquals(RequestAuth.INHERIT, AuthMapper.fromJson(JsonNull.INSTANCE))
        assertEquals(RequestAuth.INHERIT, AuthMapper.fromJson(json("""{"bearer": []}""")))
        assertEquals(RequestAuth("noauth"), AuthMapper.fromJson(json("""{"type": "noauth"}""")))
    }

    @Test
    fun `toJson writes only the edited settings, with defaults`() {
        val auth = AuthMapper.toJson(RequestAuth("apikey", listOf(KeyValue("key", "X-Key"), KeyValue("value", "v"), KeyValue("extra", "1"))))
        assertEquals(
            json(
                """{"type": "apikey", "apikey": [{"key": "key", "value": "X-Key", "type": "string"},
                {"key": "value", "value": "v", "type": "string"}, {"key": "in", "value": "header", "type": "string"}]}""",
            ),
            auth,
        )
        assertEquals(json("""{"type": "noauth"}"""), AuthMapper.toJson(RequestAuth("noauth")))
        assertNull(AuthMapper.toJson(RequestAuth.INHERIT))
    }

    @Test
    fun `toChanges sends the auth only when asked, and inherit as an explicit null`() {
        val details = RequestDetails("n", "GET", "https://x", emptyList(), emptyList(), RequestBody.NONE, RequestAuth.INHERIT)
        assertNull(RequestMapper.toChanges(details, includeBody = false).dto.auth)
        assertTrue("auth" !in RequestMapper.toChanges(details, includeBody = false).clear)

        val inherit = RequestMapper.toChanges(details, includeBody = false, includeAuth = true)
        assertTrue("auth" in inherit.clear)

        val bearer = RequestMapper.toChanges(
            details.copy(auth = RequestAuth("bearer", listOf(KeyValue("token", "t")))),
            includeBody = false,
            includeAuth = true,
        )
        assertEquals("bearer", (bearer.dto.auth as JsonObject)["type"].asString)
        assertTrue(bearer.clear.isEmpty())
    }

    @Test
    fun `toDetails reads the auth`() {
        val dto = RequestModelDto(auth = json("""{"type": "bearer", "bearer": [{"key": "token", "value": "t"}]}"""))
        val details = RequestMapper.toDetails(dto, RequestNode("r", "n", "GET", "", "c"))
        assertEquals(RequestAuth("bearer", listOf(KeyValue("token", "t"))), details.auth)
    }

    @Test
    fun `inherited takes the nearest folder with an auth, else the collection's`() {
        val bearer = json("""{"type": "bearer", "bearer": [{"key": "token", "value": "c"}]}""")
        val basic = json("""{"type": "basic", "basic": [{"key": "username", "value": "u"}]}""")
        val collection = CollectionDetailDto(
            info = CollectionInfoDto(name = "Orders"),
            auth = bearer,
            item = listOf(
                ItemDto(
                    id = "f1", name = "Admin", auth = basic,
                    item = listOf(ItemDto(id = "f2", name = "Reports", item = listOf(ItemDto(id = "r1", request = json("{}"))))),
                ),
                ItemDto(uid = "123-r2", request = json("{}")),
            ),
        )

        assertEquals(InheritedAuth(RequestAuth("basic", listOf(KeyValue("username", "u"))), "Admin"), AuthMapper.inherited(collection, "r1"))
        assertEquals(InheritedAuth(RequestAuth("bearer", listOf(KeyValue("token", "c"))), "Orders"), AuthMapper.inherited(collection, "r2"))
        assertEquals(InheritedAuth(null, null), AuthMapper.inherited(collection.copy(auth = null), "r2"))
    }
}
