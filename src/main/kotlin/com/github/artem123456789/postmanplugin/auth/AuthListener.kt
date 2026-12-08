package com.github.artem123456789.postmanplugin.auth

import com.github.artem123456789.postmanplugin.api.dto.UserDto
import com.intellij.util.messages.Topic

/** Application-wide auth state changes. Always delivered on the EDT. */
interface AuthListener {

    fun loggedIn(user: UserDto)

    /** @param reason why the session ended, shown on the login page; null for a manual logout. */
    fun loggedOut(reason: String?)

    companion object {
        @JvmField
        val TOPIC: Topic<AuthListener> = Topic.create("PostmanAgent authentication", AuthListener::class.java)
    }
}
