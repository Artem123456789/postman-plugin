package com.github.artem123456789.postmanplugin.auth

import com.intellij.credentialStore.CredentialAttributes
import com.intellij.credentialStore.Credentials
import com.intellij.credentialStore.generateServiceName
import com.intellij.ide.passwordSafe.PasswordSafe
import com.intellij.openapi.components.Service

/**
 * Keeps the Postman API key in the IDE's PasswordSafe (OS keychain / KeePass, per IDE settings).
 * PasswordSafe can block, so call these off the EDT.
 */
@Service(Service.Level.APP)
class ApiKeyStore {

    private val attributes = CredentialAttributes(generateServiceName("PostmanAgent", "Postman API key"))

    fun load(): String? = PasswordSafe.instance.getPassword(attributes)?.takeIf { it.isNotBlank() }

    fun save(apiKey: String) {
        PasswordSafe.instance.set(attributes, Credentials(USER_NAME, apiKey))
    }

    fun clear() {
        PasswordSafe.instance.set(attributes, null)
    }

    private companion object {
        const val USER_NAME = "api-key"
    }
}
