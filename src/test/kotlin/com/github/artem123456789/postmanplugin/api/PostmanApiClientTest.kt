package com.github.artem123456789.postmanplugin.api

import com.github.artem123456789.postmanplugin.api.dto.EnvironmentValueDto
import com.github.artem123456789.postmanplugin.api.dto.RequestModelDto
import com.google.gson.JsonParser
import com.sun.net.httpserver.HttpServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets

/** Runs [PostmanApiClient] against a local fake of the Postman API. */
class PostmanApiClientTest {

    private data class Recorded(val method: String, val pathAndQuery: String, val apiKey: String?, val body: String)

    private data class Reply(val status: Int, val body: String, val headers: Map<String, String> = emptyMap())

    private lateinit var server: HttpServer
    private lateinit var client: PostmanApiClient
    private val recorded = mutableListOf<Recorded>()
    private var reply = Reply(200, "{}")

    @Before
    fun setUp() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            val uri = exchange.requestURI
            recorded += Recorded(
                method = exchange.requestMethod,
                pathAndQuery = uri.rawPath + (uri.rawQuery?.let { "?$it" } ?: ""),
                apiKey = exchange.requestHeaders.getFirst("X-Api-Key"),
                body = exchange.requestBody.readBytes().toString(StandardCharsets.UTF_8),
            )
            val bytes = reply.body.toByteArray(StandardCharsets.UTF_8)
            reply.headers.forEach { (k, v) -> exchange.responseHeaders.add(k, v) }
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(reply.status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        client = PostmanApiClient("test-key", "http://127.0.0.1:${server.address.port}")
    }

    @After
    fun tearDown() {
        server.stop(0)
    }

    @Test
    fun `me sends the api key and parses the user`() {
        reply = Reply(200, """{"user":{"id":42,"username":"jdoe","fullName":"Jane Doe","email":"j@example.com"}}""")

        val user = client.me()

        assertEquals(42L, user.id)
        assertEquals("Jane Doe", user.displayName)
        assertEquals(Recorded("GET", "/me", "test-key", ""), recorded.single())
    }

    @Test
    fun `listCollections filters by workspace`() {
        reply = Reply(200, """{"collections":[{"id":"c1","uid":"7-c1","name":"Orders"},{"id":"c2","uid":"7-c2","name":"Users"}]}""")

        val collections = client.listCollections("ws 1")

        assertEquals(listOf("Orders", "Users"), collections.map { it.name })
        assertEquals("7-c1", collections[0].uid)
        assertEquals("/collections?workspace=ws+1", recorded.single().pathAndQuery)
    }

    @Test
    fun `getCollection parses nested items`() {
        reply = Reply(
            200,
            """{"collection":{"info":{"name":"Orders"},"item":[{"id":"f1","name":"Folder","item":[{"id":"r1","name":"Get","request":{"method":"GET","url":"https://x"}}]}]}}""",
        )

        val collection = client.getCollection("7-c1")

        assertEquals("Orders", collection.info?.name)
        assertEquals("r1", collection.item!![0].item!![0].id)
        assertEquals("/collections/7-c1", recorded.single().pathAndQuery)
    }

    @Test
    fun `createFolder posts the name and parent folder`() {
        reply = Reply(200, """{"data":{"id":"f2","name":"Child"},"model_id":"f2"}""")

        val folder = client.createFolder("c1", "Child", parentFolderId = "f1")

        assertEquals("f2", folder.id)
        val call = recorded.single()
        assertEquals("POST", call.method)
        assertEquals("/collections/c1/folders", call.pathAndQuery)
        val body = JsonParser.parseString(call.body).asJsonObject
        assertEquals("Child", body["name"].asString)
        assertEquals("f1", body["folder"].asString)
    }

    @Test
    fun `createRequest puts the folder in the query`() {
        reply = Reply(200, """{"data":{"id":"r9","name":"New"}}""")

        val created = client.createRequest("c1", "f1", RequestModelDto(name = "New", method = "POST", url = "https://x"))

        assertEquals("r9", created.id)
        assertEquals("/collections/c1/requests?folder=f1", recorded.single().pathAndQuery)
    }

    @Test
    fun `updateRequest sends only the changed fields`() {
        reply = Reply(200, """{"data":{"id":"r1"}}""")

        client.updateRequest("c1", "r1", RequestModelDto(name = "Renamed"))

        val call = recorded.single()
        assertEquals("PUT", call.method)
        assertEquals("/collections/c1/requests/r1", call.pathAndQuery)
        assertEquals(setOf("name"), JsonParser.parseString(call.body).asJsonObject.keySet())
    }

    @Test
    fun `updateRequest sends cleared fields as explicit nulls`() {
        reply = Reply(200, """{"data":{"id":"r1"}}""")

        client.updateRequest("c1", "r1", RequestModelDto(name = "N"), clear = setOf("dataMode"))

        val body = JsonParser.parseString(recorded.single().body).asJsonObject
        assertEquals(setOf("name", "dataMode"), body.keySet())
        assertTrue(body["dataMode"].isJsonNull)
    }

    @Test
    fun `listEnvironments filters by workspace`() {
        reply = Reply(200, """{"environments":[{"id":"e1","uid":"7-e1","name":"Local"}]}""")

        val environments = client.listEnvironments("w1")

        assertEquals("7-e1", environments.single().uid)
        assertEquals("/environments?workspace=w1", recorded.single().pathAndQuery)
    }

    @Test
    fun `getEnvironment parses the values`() {
        reply = Reply(200, """{"environment":{"id":"e1","name":"Local","values":[{"key":"baseUrl","value":"http://x","enabled":true,"type":"default"}]}}""")

        val environment = client.getEnvironment("7-e1")

        assertEquals("baseUrl", environment.values!!.single().key)
        assertEquals("/environments/7-e1", recorded.single().pathAndQuery)
    }

    @Test
    fun `createEnvironment posts into the workspace`() {
        reply = Reply(200, """{"environment":{"id":"e2","uid":"7-e2","name":"Staging"}}""")

        val created = client.createEnvironment("w1", "Staging")

        assertEquals("7-e2", created.uid)
        val call = recorded.single()
        assertEquals("POST", call.method)
        assertEquals("/environments?workspace=w1", call.pathAndQuery)
        assertEquals("""{"environment":{"name":"Staging","values":[]}}""", call.body)
    }

    @Test
    fun `updateEnvironment puts the name and every value`() {
        reply = Reply(200, """{"environment":{"id":"e1","uid":"7-e1","name":"Local"}}""")

        client.updateEnvironment("7-e1", "Local", listOf(EnvironmentValueDto("token", "s", true, "secret")))

        val call = recorded.single()
        assertEquals("PUT", call.method)
        assertEquals("/environments/7-e1", call.pathAndQuery)
        assertEquals(
            """{"environment":{"name":"Local","values":[{"key":"token","value":"s","enabled":true,"type":"secret"}]}}""",
            call.body,
        )
    }

    @Test
    fun `renameCollection uses PATCH with only the name`() {
        reply = Reply(200, """{"collection":{"id":"c1","name":"New"}}""")

        client.renameCollection("c1", "New")

        val call = recorded.single()
        assertEquals("PATCH", call.method)
        assertEquals("""{"collection":{"info":{"name":"New"}}}""", call.body)
    }

    @Test
    fun `delete works with an empty response body`() {
        reply = Reply(204, "")

        client.deleteRequest("c1", "r1")

        assertEquals("DELETE", recorded.single().method)
    }

    @Test
    fun `401 maps to Unauthorized with the server message`() {
        reply = Reply(401, """{"error":{"name":"AuthenticationError","message":"Invalid API Key."}}""")

        val error = expect<PostmanApiException.Unauthorized> { client.me() }

        assertEquals("Invalid API Key.", error.message)
    }

    @Test
    fun `404 maps to NotFound`() {
        reply = Reply(404, """{"error":{"name":"instanceNotFoundError","message":"Not found"}}""")

        expect<PostmanApiException.NotFound> { client.getCollection("missing") }
    }

    @Test
    fun `429 maps to RateLimited with Retry-After`() {
        reply = Reply(429, """{"error":{"name":"rateLimited","message":"Slow down"}}""", mapOf("Retry-After" to "12"))

        val error = expect<PostmanApiException.RateLimited> { client.listWorkspaces() }

        assertEquals(12L, error.retryAfterSeconds)
    }

    @Test
    fun `500 with a non-JSON body maps to Http`() {
        reply = Reply(500, "Internal error")

        val error = expect<PostmanApiException.Http> { client.listWorkspaces() }

        assertEquals(500, error.status)
        assertEquals("Internal error", error.message)
    }

    @Test
    fun `unreachable server maps to Network`() {
        server.stop(0)

        val error = expect<PostmanApiException.Network> { client.me() }

        assertTrue(error.cause != null)
    }

    private inline fun <reified T : Throwable> expect(block: () -> Unit): T {
        try {
            block()
        } catch (e: Throwable) {
            if (e is T) return e
            throw AssertionError("Expected ${T::class.simpleName} but got $e", e)
        }
        fail("Expected ${T::class.simpleName}")
        throw IllegalStateException()
    }
}
