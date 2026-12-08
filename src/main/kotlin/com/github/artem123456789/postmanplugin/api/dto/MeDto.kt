package com.github.artem123456789.postmanplugin.api.dto

// All DTO properties are nullable with defaults: Gson bypasses Kotlin null-safety, and the defaults
// give every class a no-arg constructor.

/** `GET /me` */
data class MeResponse(val user: UserDto? = null)

data class UserDto(
    val id: Long? = null,
    val username: String? = null,
    val email: String? = null,
    val fullName: String? = null,
) {
    val displayName: String
        get() = fullName?.takeIf { it.isNotBlank() } ?: username ?: email ?: "Postman user"
}

/** Body of a non-2xx response: `{"error": {"name": "...", "message": "..."}}`. */
data class ErrorResponse(val error: ErrorDto? = null)

data class ErrorDto(val name: String? = null, val message: String? = null)
