package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.model.PostmanNode
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class BridgeJsonTest {

    @Test
    fun `serializes kind and key next to the fields`() {
        val json = JsonParser.parseString(BridgeJson.gson.toJson(RequestNode("r1", "List", "GET", "https://x", "c1"))).asJsonObject

        assertEquals("request", json["kind"].asString)
        assertEquals("request:r1", json["key"].asString)
        assertEquals("GET", json["method"].asString)
    }

    @Test
    fun `rejects unknown kinds and incomplete nodes`() {
        assertThrows(JsonParseException::class.java) {
            BridgeJson.gson.fromJson("""{"kind": "planet", "id": "x", "name": "y"}""", PostmanNode::class.java)
        }
        assertThrows(JsonParseException::class.java) {
            BridgeJson.gson.fromJson("""{"kind": "request", "id": "r1", "name": "y"}""", PostmanNode::class.java)
        }
    }
}
