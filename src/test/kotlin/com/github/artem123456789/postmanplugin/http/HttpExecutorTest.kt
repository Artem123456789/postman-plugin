package com.github.artem123456789.postmanplugin.http

import com.github.artem123456789.postmanplugin.model.FormField
import com.github.artem123456789.postmanplugin.model.KeyValue
import com.sun.net.httpserver.HttpServer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.net.InetSocketAddress
import java.net.http.HttpClient
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Runs [HttpExecutor] against a local server that records what it receives. */
class HttpExecutorTest {

    private class Received(val method: String, val pathAndQuery: String, val headers: Map<String, String>, val body: String)

    private class Reply(val status: Int, val body: ByteArray, val headers: Map<String, String> = emptyMap())

    private lateinit var server: HttpServer
    private lateinit var baseUrl: String
    private val executor = HttpExecutor(HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).build())
    private val received = mutableListOf<Received>()
    private var reply = Reply(200, "ok".toByteArray(), mapOf("Content-Type" to "text/plain"))
    private val release = CountDownLatch(1)
    private var hold = false

    @Before
    fun setUp() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.executor = Executors.newCachedThreadPool()
        server.createContext("/") { exchange ->
            val uri = exchange.requestURI
            synchronized(received) {
                received += Received(
                    method = exchange.requestMethod,
                    pathAndQuery = uri.rawPath + (uri.rawQuery?.let { "?$it" } ?: ""),
                    headers = exchange.requestHeaders.mapKeys { it.key.lowercase() }.mapValues { it.value.joinToString(",") },
                    body = exchange.requestBody.readBytes().toString(StandardCharsets.UTF_8),
                )
            }
            if (hold) release.await(5, TimeUnit.SECONDS)
            reply.headers.forEach { (k, v) -> exchange.responseHeaders.add(k, v) }
            exchange.sendResponseHeaders(reply.status, if (reply.body.isEmpty()) -1 else reply.body.size.toLong())
            exchange.responseBody.use { it.write(reply.body) }
        }
        server.start()
        baseUrl = "http://127.0.0.1:${server.address.port}"
    }

    @After
    fun tearDown() {
        release.countDown()
        server.stop(0)
    }

    private fun send(request: OutgoingRequest) = executor.send(request)

    @Test
    fun `sends method, enabled headers and a raw json body with a default content type`() {
        val result = send(
            OutgoingRequest(
                method = "post",
                url = "$baseUrl/items?q=1",
                headers = listOf(KeyValue("X-Trace", "abc"), KeyValue("X-Off", "1", enabled = false)),
                body = OutgoingBody(mode = "raw", raw = """{"a":1}""", language = "json"),
            ),
        )

        val call = received.single()
        assertEquals("POST", call.method)
        assertEquals("/items?q=1", call.pathAndQuery)
        assertEquals("abc", call.headers["x-trace"])
        assertNull(call.headers["x-off"])
        assertEquals("application/json", call.headers["content-type"])
        assertEquals(HttpExecutor.USER_AGENT, call.headers["user-agent"])
        assertEquals("""{"a":1}""", call.body)
        assertEquals(200, result.status)
        assertEquals("ok", result.body)
        assertEquals(2L, result.size)
        assertTrue(result.headers.any { it.key.equals("Content-Type", true) && it.value == "text/plain" })
    }

    @Test
    fun `a content type set by the user wins`() {
        send(
            OutgoingRequest(
                "PUT", baseUrl,
                headers = listOf(KeyValue("Content-Type", "application/vnd.api+json")),
                body = OutgoingBody("raw", "{}", "json"),
            ),
        )

        assertEquals("application/vnd.api+json", received.single().headers["content-type"])
    }

    @Test
    fun `urlencoded fields are form-encoded`() {
        send(
            OutgoingRequest(
                "POST", baseUrl,
                body = OutgoingBody("urlencoded", fields = listOf(FormField("a", "1 2"), FormField("b", "&"), FormField("c", "x", enabled = false))),
            ),
        )

        val call = received.single()
        assertEquals("a=1+2&b=%26", call.body)
        assertEquals("application/x-www-form-urlencoded", call.headers["content-type"])
    }

    @Test
    fun `form-data sends text parts with a boundary and skips files`() {
        val result = send(
            OutgoingRequest(
                "POST", baseUrl,
                headers = listOf(KeyValue("Content-Type", "multipart/form-data")),
                body = OutgoingBody("formdata", fields = listOf(FormField("name", "Jane"), FormField("avatar", "", type = "file"))),
            ),
        )

        val call = received.single()
        val contentType = call.headers["content-type"]!!
        assertTrue(contentType, contentType.startsWith("multipart/form-data; boundary="))
        val boundary = contentType.substringAfter("boundary=")
        assertEquals("--$boundary\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nJane\r\n--$boundary--\r\n", call.body)
        assertTrue(result.notes.single().contains("avatar"))
    }

    @Test
    fun `restricted headers are skipped with a note`() {
        val result = send(OutgoingRequest("GET", baseUrl, headers = listOf(KeyValue("Host", "evil"), KeyValue("Connection", "close"))))

        assertEquals("127.0.0.1:${server.address.port}", received.single().headers["host"])
        assertEquals(2, result.notes.size)
    }

    @Test
    fun `an error status is a result`() {
        reply = Reply(404, """{"error":"nope"}""".toByteArray(), mapOf("Content-Type" to "application/json"))

        val result = send(OutgoingRequest("GET", "$baseUrl/missing"))

        assertEquals(404, result.status)
        assertEquals("""{"error":"nope"}""", result.body)
        assertEquals("application/json", result.contentType)
    }

    @Test
    fun `images come back as base64 and other binary bodies as size only`() {
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0, 1, 2)
        reply = Reply(200, png, mapOf("Content-Type" to "image/png"))
        val image = send(OutgoingRequest("GET", baseUrl))
        assertArrayEquals(png, Base64.getDecoder().decode(image.bodyBase64))
        assertNull(image.body)

        reply = Reply(200, byteArrayOf(0, -1, -2, 3), mapOf("Content-Type" to "application/octet-stream"))
        val binary = send(OutgoingRequest("GET", baseUrl))
        assertNull(binary.body)
        assertNull(binary.bodyBase64)
        assertEquals(4L, binary.size)
    }

    @Test
    fun `text without a content type is detected`() {
        reply = Reply(200, "héllo".toByteArray())

        assertEquals("héllo", send(OutgoingRequest("GET", baseUrl)).body)
    }

    @Test
    fun `long bodies are truncated`() {
        reply = Reply(200, ByteArray(HttpExecutor.MAX_BODY_BYTES + 1000) { 'a'.code.toByte() }, mapOf("Content-Type" to "text/plain"))

        val result = send(OutgoingRequest("GET", baseUrl))

        assertTrue(result.truncated)
        assertEquals(HttpExecutor.MAX_BODY_BYTES, result.body!!.length)
        assertEquals(HttpExecutor.MAX_BODY_BYTES + 1000L, result.size)
    }

    @Test
    fun `urls without a scheme get http and bad urls fail early`() {
        assertEquals("http://localhost:8080/x", HttpExecutor.parseUrl("localhost:8080/x").toString())
        assertEquals("https://x.io/a%20b", HttpExecutor.parseUrl(" https://x.io/a b ").toString())
        expect<RequestExecutionException> { HttpExecutor.parseUrl("") }
        expect<RequestExecutionException> { HttpExecutor.parseUrl("ftp://x.io") }
        expect<RequestExecutionException> { HttpExecutor.parseUrl("{{baseUrl}}/users") }
    }

    @Test
    fun `unreachable host is a RequestExecutionException`() {
        server.stop(0)

        expect<RequestExecutionException> { send(OutgoingRequest("GET", baseUrl)) }
    }

    @Test
    fun `a pending request can be cancelled`() {
        hold = true
        val pending = executor.start(OutgoingRequest("GET", baseUrl))
        Thread.sleep(200)

        pending.cancel()

        expect<RequestCancelledException> { pending.await() }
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
