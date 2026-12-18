package com.github.artem123456789.postmanplugin.bridge

import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.github.artem123456789.postmanplugin.auth.AuthService.RestoreResult
import com.github.artem123456789.postmanplugin.http.HttpResult
import com.github.artem123456789.postmanplugin.http.OutgoingBody
import com.github.artem123456789.postmanplugin.http.OutgoingRequest
import com.github.artem123456789.postmanplugin.http.RequestCancelledException
import com.github.artem123456789.postmanplugin.http.RequestExecutionException
import com.github.artem123456789.postmanplugin.model.CollectionNode
import com.github.artem123456789.postmanplugin.model.EnvironmentDetails
import com.github.artem123456789.postmanplugin.model.EnvironmentNode
import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.FolderNode
import com.github.artem123456789.postmanplugin.model.InheritedAuth
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.github.artem123456789.postmanplugin.model.PostmanNode
import com.github.artem123456789.postmanplugin.model.RequestAuth
import com.github.artem123456789.postmanplugin.model.RequestBody
import com.github.artem123456789.postmanplugin.model.RequestDetails
import com.github.artem123456789.postmanplugin.model.RequestNode
import com.github.artem123456789.postmanplugin.model.TreeItem
import com.github.artem123456789.postmanplugin.model.Variable
import com.github.artem123456789.postmanplugin.model.WorkspaceNode
import com.google.gson.JsonObject
import com.google.gson.JsonPrimitive
import com.google.gson.JsonParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BridgeRouterTest {

    /** Records calls; every method not overridden here fails the test. */
    private open class FakeBackend : PostmanBackend {
        val calls = mutableListOf<String>()
        override fun restoreSession(): RestoreResult = error("unexpected")
        override fun connect(apiKey: String): UserDto = error("unexpected")
        override fun logout() { calls += "logout" }
        override fun listWorkspaces(): List<WorkspaceNode> = error("unexpected")
        override fun createWorkspace(name: String): WorkspaceNode = error("unexpected")
        override fun listCollections(workspace: WorkspaceNode): List<CollectionNode> = error("unexpected")
        override fun loadCollectionTree(collection: CollectionNode): List<TreeItem> = error("unexpected")
        override fun createCollection(workspace: WorkspaceNode, name: String): CollectionNode = error("unexpected")
        override fun createFolder(collectionId: String, parentFolderId: String?, name: String): FolderNode = error("unexpected")
        override fun getRequest(request: RequestNode): RequestDetails = error("unexpected")
        override fun createRequest(collectionId: String, folderId: String?, name: String, method: String, url: String): RequestNode =
            error("unexpected")
        override fun updateRequest(request: RequestNode, details: RequestDetails, includeBody: Boolean, includeAuth: Boolean): RequestNode =
            error("unexpected")
        override fun inheritedAuth(request: RequestNode): InheritedAuth = error("unexpected")
        override fun collectionVariables(collectionId: String): List<KeyValue> = error("unexpected")
        override fun listEnvironments(workspace: WorkspaceNode): List<EnvironmentNode> = error("unexpected")
        override fun getEnvironment(environment: EnvironmentNode): EnvironmentDetails = error("unexpected")
        override fun createEnvironment(workspace: WorkspaceNode, name: String): EnvironmentNode = error("unexpected")
        override fun updateEnvironment(environment: EnvironmentNode, details: EnvironmentDetails): EnvironmentNode = error("unexpected")
        override fun sendHttp(sendId: String, request: OutgoingRequest): HttpResult = error("unexpected")
        override fun cancelHttp(sendId: String) { calls += "cancel $sendId" }
        override fun rename(node: PostmanNode, name: String) { calls += "rename ${node.key} $name" }
        override fun delete(node: PostmanNode) { calls += "delete ${node.key}" }
        override fun openUrl(url: String) { calls += "open $url" }
    }

    private val workspace = WorkspaceNode("w1", "Main", null)
    private val collection = CollectionNode("c1", "7-c1", "Orders", "w1")
    private val request = RequestNode("r1", "List", "GET", "https://x", "c1")
    private val environment = EnvironmentNode("e1", "7-e1", "Local", "w1")

    private fun router(backend: PostmanBackend) = BridgeRouter(backend) { "msg: ${it.message}" }

    private fun call(backend: PostmanBackend, method: String, params: String = "{}"): JsonObject =
        JsonParser.parseString(router(backend).dispatch("""{"id": 7, "method": "$method", "params": $params}""")).asJsonObject

    private fun nodeJson(node: PostmanNode) = BridgeJson.gson.toJson(node)

    @Test
    fun `successful call returns ok with the result and the same id`() {
        val backend = object : FakeBackend() {
            override fun listWorkspaces() = listOf(workspace)
        }

        val response = call(backend, "workspaces.list")

        assertEquals(7, response["id"].asInt)
        assertTrue(response["ok"].asBoolean)
        val first = response["result"].asJsonArray[0].asJsonObject
        assertEquals("workspace", first["kind"].asString)
        assertEquals("workspace:w1", first["key"].asString)
        assertTrue("null fields are sent as null", first.has("type") && first["type"].isJsonNull)
    }

    @Test
    fun `node parameters are parsed by kind`() {
        var received: CollectionNode? = null
        val backend = object : FakeBackend() {
            override fun loadCollectionTree(collection: CollectionNode): List<TreeItem> {
                received = collection
                return listOf(TreeItem(FolderNode("f1", "Admin", "c1"), listOf(TreeItem(request))))
            }
        }

        val response = call(backend, "collections.tree", """{"collection": ${nodeJson(collection)}}""")

        assertEquals(collection, received)
        val folder = response["result"].asJsonArray[0].asJsonObject
        assertEquals("folder", folder["node"].asJsonObject["kind"].asString)
        assertEquals("request:r1", folder["children"].asJsonArray[0].asJsonObject["node"].asJsonObject["key"].asString)
    }

    @Test
    fun `unit results are sent as null`() {
        val backend = FakeBackend()

        val response = call(backend, "nodes.delete", """{"node": ${nodeJson(request)}}""")

        assertTrue(response["ok"].asBoolean)
        assertTrue(response["result"].isJsonNull)
        assertEquals(listOf("delete request:r1"), backend.calls)
    }

    @Test
    fun `requests update parses details and includeBody`() {
        var received: Triple<RequestNode, RequestDetails, Boolean>? = null
        var receivedIncludeAuth: Boolean? = null
        val backend = object : FakeBackend() {
            override fun updateRequest(request: RequestNode, details: RequestDetails, includeBody: Boolean, includeAuth: Boolean): RequestNode {
                received = Triple(request, details, includeBody)
                receivedIncludeAuth = includeAuth
                return request.copy(name = details.name)
            }
        }
        val details = """{"name": "Renamed", "method": "POST", "url": "https://y?a=1",
            "params": [{"key": "a", "value": "1", "enabled": true}, {"key": "b", "value": "2", "enabled": false}],
            "headers": [{"key": "A", "value": "1"}, {"value": "no key"}],
            "body": {"mode": "formdata", "raw": "", "language": "text", "urlencoded": [],
                     "formdata": [{"key": "f", "value": "", "enabled": true, "type": "file", "src": "/a.png"}]},
            "auth": {"type": "bearer", "params": [{"key": "token", "value": "t"}]}}"""

        val response = call(
            backend,
            "requests.update",
            """{"request": ${nodeJson(request)}, "details": $details, "includeBody": true, "includeAuth": true}""",
        )

        assertTrue(response.toString(), response["ok"].asBoolean)
        val expected = RequestDetails(
            name = "Renamed",
            method = "POST",
            url = "https://y?a=1",
            params = listOf(KeyValue("a", "1"), KeyValue("b", "2", enabled = false)),
            headers = listOf(KeyValue("A", "1")),
            body = RequestBody("formdata", formdata = listOf(FormField("f", "", true, "file", JsonPrimitive("/a.png")))),
            auth = RequestAuth("bearer", listOf(KeyValue("token", "t"))),
        )
        assertEquals(Triple(request, expected, true), received)
        assertEquals(true, receivedIncludeAuth)
        assertEquals("Renamed", response["result"].asJsonObject["name"].asString)
    }

    @Test
    fun `requests get returns the details with their body`() {
        val backend = object : FakeBackend() {
            override fun getRequest(request: RequestNode) = RequestDetails(
                "List", "GET", "https://x", emptyList(), listOf(KeyValue("A", "1", false)), RequestBody("raw", "{}", "json"),
            )
        }

        val result = call(backend, "requests.get", """{"request": ${nodeJson(request)}}""")["result"].asJsonObject

        assertEquals(false, result["headers"].asJsonArray[0].asJsonObject["enabled"].asBoolean)
        assertEquals("json", result["body"].asJsonObject["language"].asString)
        assertEquals("raw", result["body"].asJsonObject["mode"].asString)
    }

    @Test
    fun `environments update parses the variables`() {
        var received: EnvironmentDetails? = null
        val backend = object : FakeBackend() {
            override fun updateEnvironment(environment: EnvironmentNode, details: EnvironmentDetails): EnvironmentNode {
                received = details
                return environment.copy(name = details.name)
            }
        }
        val details = """{"name": "Prod", "values": [{"key": "token", "value": "s", "enabled": false, "secret": true}, {"key": "baseUrl"}]}"""

        val response = call(backend, "environments.update", """{"environment": ${nodeJson(environment)}, "details": $details}""")

        assertEquals(EnvironmentDetails("Prod", listOf(Variable("token", "s", false, true), Variable("baseUrl", ""))), received)
        assertEquals("environment:e1", response["result"].asJsonObject["key"].asString)
    }

    @Test
    fun `http send parses the outgoing request and returns the result`() {
        var received: Pair<String, OutgoingRequest>? = null
        val backend = object : FakeBackend() {
            override fun sendHttp(sendId: String, request: OutgoingRequest): HttpResult {
                received = sendId to request
                return HttpResult(201, listOf(KeyValue("A", "1")), "{}", null, "application/json", 2, 5, false, request.url, emptyList())
            }
        }
        val outgoing = """{"method": "POST", "url": "https://x", "headers": [{"key": "A", "value": "1", "enabled": true}],
            "body": {"mode": "urlencoded", "fields": [{"key": "a", "value": "1"}]}}"""

        val response = call(backend, "http.send", """{"sendId": "s1", "request": $outgoing}""")

        assertEquals(
            "s1" to OutgoingRequest("POST", "https://x", listOf(KeyValue("A", "1")), OutgoingBody("urlencoded", fields = listOf(FormField("a", "1")))),
            received,
        )
        assertEquals(201, response["result"].asJsonObject["status"].asInt)
    }

    @Test
    fun `send failures and cancels have their own codes`() {
        fun failing(error: Throwable) = object : FakeBackend() {
            override fun sendHttp(sendId: String, request: OutgoingRequest): HttpResult = throw error
        }
        val params = """{"sendId": "s1", "request": {"method": "GET", "url": "https://x"}}"""

        assertEquals("requestFailed", call(failing(RequestExecutionException("refused")), "http.send", params)["error"].asJsonObject["code"].asString)
        assertEquals("cancelled", call(failing(RequestCancelledException()), "http.send", params)["error"].asJsonObject["code"].asString)

        val backend = FakeBackend()
        call(backend, "http.cancel", """{"sendId": "s1"}""")
        assertEquals(listOf("cancel s1"), backend.calls)
    }

    @Test
    fun `wrong node kind is a badRequest`() {
        val response = call(FakeBackend(), "collections.list", """{"workspace": ${nodeJson(collection)}}""")

        assertFalse(response["ok"].asBoolean)
        assertEquals("badRequest", response["error"].asJsonObject["code"].asString)
    }

    @Test
    fun `missing parameter and unknown method are badRequest`() {
        assertEquals("badRequest", call(FakeBackend(), "workspaces.create")["error"].asJsonObject["code"].asString)
        assertEquals("badRequest", call(FakeBackend(), "nope")["error"].asJsonObject["code"].asString)
    }

    @Test
    fun `api errors keep their code and use the user message`() {
        val backend = object : FakeBackend() {
            override fun listWorkspaces(): List<WorkspaceNode> = throw PostmanApiException.RateLimited(5, "slow down")
        }

        val error = call(backend, "workspaces.list")["error"].asJsonObject

        assertEquals("rateLimited", error["code"].asString)
        assertEquals("msg: slow down", error["message"].asString)
    }

    @Test
    fun `restore maps every outcome`() {
        fun restore(result: () -> RestoreResult) = call(object : FakeBackend() {
            override fun restoreSession() = result()
        }, "auth.restore")["result"].asJsonObject

        assertEquals("noSavedKey", restore { RestoreResult.NoSavedKey }["status"].asString)

        val restored = restore { RestoreResult.Restored(UserDto(1, "jdoe", "j@x.com", "Jane Doe")) }
        assertEquals("restored", restored["status"].asString)
        assertEquals("Jane Doe", restored["user"].asJsonObject["name"].asString)

        val failed = restore { RestoreResult.Failed("key", PostmanApiException.Network(java.io.IOException("offline"))) }
        assertEquals("failed", failed["status"].asString)
        assertEquals("network", failed["error"].asJsonObject["code"].asString)
        assertFalse("the saved key never reaches the page", failed.toString().contains("\"key\""))

        assertEquals("savedKeyRejected", restore { throw PostmanApiException.Unauthorized("bad") }["status"].asString)
    }

    @Test
    fun `openUrl accepts only http links`() {
        val backend = FakeBackend()

        assertTrue(call(backend, "ui.openUrl", """{"url": "https://go.postman.co/x"}""")["ok"].asBoolean)
        assertFalse(call(backend, "ui.openUrl", """{"url": "file:///etc/passwd"}""")["ok"].asBoolean)
        assertEquals(listOf("open https://go.postman.co/x"), backend.calls)
    }

    @Test
    fun `malformed request is answered without an id`() {
        val response = JsonParser.parseString(router(FakeBackend()).dispatch("not json")).asJsonObject

        assertFalse(response.has("id"))
        assertEquals("badRequest", response["error"].asJsonObject["code"].asString)
    }

    @Test
    fun `node json round-trips every kind`() {
        val nodes = listOf(workspace, collection, FolderNode("f1", "Admin", "c1"), request, environment)
        for (node in nodes) {
            assertEquals(node, BridgeJson.gson.fromJson(nodeJson(node), PostmanNode::class.java))
        }
    }
}
