package com.github.artem123456789.postmanplugin.auth

import com.intellij.openapi.components.service
import com.intellij.testFramework.fixtures.BasePlatformTestCase

class ApiKeyStoreTest : BasePlatformTestCase() {

    override fun tearDown() {
        try {
            service<ApiKeyStore>().clear()
        } finally {
            super.tearDown()
        }
    }

    fun testSaveLoadAndClear() {
        val store = service<ApiKeyStore>()
        store.clear()
        assertNull(store.load())

        store.save("PMAK-test-123")
        assertEquals("PMAK-test-123", store.load())

        store.clear()
        assertNull(store.load())
    }

    fun testAuthServiceStartsLoggedOut() {
        val auth = service<AuthService>()
        assertFalse(auth.isLoggedIn)
        assertNull(auth.currentUser)
    }
}
