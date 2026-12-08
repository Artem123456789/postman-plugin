package com.github.artem123456789.postmanplugin.auth

import com.github.artem123456789.postmanplugin.api.PostmanApiClient
import com.github.artem123456789.postmanplugin.api.PostmanApiException
import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.util.net.ssl.CertificateManager
import java.net.http.HttpClient
import java.time.Duration

/**
 * Owns the logged-in session: the validated API key, the client built from it and the Postman user.
 * Methods marked "background" make network or PasswordSafe calls and must not run on the EDT.
 */
@Service(Service.Level.APP)
class AuthService {

    private class Session(val client: PostmanApiClient, val user: UserDto)

    sealed interface RestoreResult {
        object NoSavedKey : RestoreResult
        data class Restored(val user: UserDto) : RestoreResult

        /** A saved key exists but could not be checked (e.g. offline). The key is kept. */
        data class Failed(val savedKey: String, val error: Throwable) : RestoreResult
    }

    @Volatile
    private var session: Session? = null

    val currentUser: UserDto? get() = session?.user

    val isLoggedIn: Boolean get() = session != null

    /** Background. Validates [apiKey] with `GET /me`, saves it and starts a session. */
    fun connect(apiKey: String): UserDto {
        val key = apiKey.trim()
        val client = createClient(key)
        val user = client.me()
        service<ApiKeyStore>().save(key)
        session = Session(client, user)
        publish { it.loggedIn(user) }
        return user
    }

    /**
     * Background. Restores the session from the saved key, if there is one.
     * A key that Postman rejects (401) is deleted and [PostmanApiException.Unauthorized] is thrown.
     */
    fun restoreSession(): RestoreResult {
        session?.let { return RestoreResult.Restored(it.user) }
        val store = service<ApiKeyStore>()
        val key = store.load() ?: return RestoreResult.NoSavedKey
        val client = createClient(key)
        val user = try {
            client.me()
        } catch (e: PostmanApiException.Unauthorized) {
            store.clear()
            throw e
        } catch (e: PostmanApiException) {
            return RestoreResult.Failed(key, e)
        }
        session = Session(client, user)
        publish { it.loggedIn(user) }
        return RestoreResult.Restored(user)
    }

    /** Ends the session and forgets the saved key. Safe to call from any thread. */
    fun logout(reason: String? = null) {
        session = null
        ApplicationManager.getApplication().executeOnPooledThread { service<ApiKeyStore>().clear() }
        publish { it.loggedOut(reason) }
    }

    /**
     * Background. Runs [block] with the session's client. A 401 means the key was revoked,
     * so the session ends and the error is rethrown.
     */
    fun <T> withApi(block: (PostmanApiClient) -> T): T {
        val current = session ?: throw PostmanApiException.Unauthorized("Not connected to Postman")
        try {
            return block(current.client)
        } catch (e: PostmanApiException.Unauthorized) {
            if (session === current) logout(e.message)
            throw e
        }
    }

    private fun createClient(apiKey: String) = PostmanApiClient(apiKey, httpClient = ideHttpClient)

    private fun publish(event: (AuthListener) -> Unit) {
        val app = ApplicationManager.getApplication()
        app.invokeLater({ event(app.messageBus.syncPublisher(AuthListener.TOPIC)) }, ModalityState.any())
    }

    /** Trusts the certificates configured in the IDE (Settings | Tools | Server Certificates). */
    private val ideHttpClient: HttpClient by lazy {
        val builder = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
        try {
            builder.sslContext(CertificateManager.getInstance().sslContext)
        } catch (e: Exception) {
            thisLogger().warn("Falling back to the JDK default SSL context", e)
        }
        builder.build()
    }
}
