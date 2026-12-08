package com.github.artem123456789.postmanplugin.model

import com.github.artem123456789.postmanplugin.api.dto.CollectionDetailResponse
import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Test

class CollectionMapperTest {

    private val collection = CollectionNode(id = "c1", uid = "7-c1", name = "Orders", workspaceId = "w1")

    private val json = """
        {"collection": {
          "info": {"_postman_id": "c1", "name": "Orders", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
          "item": [
            {"id": "f1", "name": "Admin", "item": [
              {"id": "r1", "name": "List orders", "request": {"method": "get", "url": {"raw": "{{base}}/orders", "host": ["{{base}}"]}}},
              {"id": "f2", "name": "Nested", "item": []}
            ]},
            {"uid": "7-r2-abc", "name": "Ping", "request": "https://example.com/ping"},
            {"id": "r3", "name": "", "request": {"method": "POST", "url": "https://example.com/orders"}},
            {"name": "No id at all", "request": {"method": "GET"}}
          ]
        }}
    """.trimIndent()

    @Test
    fun `maps folders and requests recursively`() {
        val detail = Gson().fromJson(json, CollectionDetailResponse::class.java).collection!!

        val tree = CollectionMapper.toTree(collection, detail)

        val expected = listOf(
            TreeItem(
                FolderNode("f1", "Admin", "c1"),
                listOf(
                    TreeItem(RequestNode("r1", "List orders", "GET", "{{base}}/orders", "c1")),
                    TreeItem(FolderNode("f2", "Nested", "c1")),
                ),
            ),
            // A uid is "<owner>-<id>": the id is everything after the first dash.
            TreeItem(RequestNode("r2-abc", "Ping", "GET", "https://example.com/ping", "c1")),
            TreeItem(RequestNode("r3", CollectionMapper.UNNAMED, "POST", "https://example.com/orders", "c1")),
            // Items with neither id nor uid are skipped: they could not be edited.
        )
        assertEquals(expected, tree)
    }

    @Test
    fun `empty collection maps to no items`() {
        val detail = Gson().fromJson("""{"collection":{"info":{"name":"Empty"}}}""", CollectionDetailResponse::class.java).collection!!

        assertEquals(emptyList<TreeItem>(), CollectionMapper.toTree(collection, detail))
    }
}
