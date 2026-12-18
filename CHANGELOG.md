<!-- Keep a Changelog guide -> https://keepachangelog.com -->

# postman-plugin Changelog

## [Unreleased]

### Changed

- Removed the upper IDE version limit, so the plugin installs on 2024.3, 2025.x and newer IDEs (it required 242.* or older). The oldest supported IDE is now 2023.3 (build 233).
- Updated the build to Gradle 9.9, IntelliJ Platform Gradle Plugin 2.20 and Kotlin 2.3.

- Replaced the embedded postman.com browser with a client for the Postman API. Its UI is a React app in JCEF that follows the IDE theme.

### Added

- API-key login page; the key is stored in the IDE password safe.
- Explorer tree for workspaces, collections, folders and requests.
- Create, rename and delete workspaces, collections, folders and requests.
- Request details editor (name, method, URL, headers, raw body).
- Postman-style request editor with tabs for open requests, a method + URL bar, and Params / Headers / Body sections.
- Authorization tab in the request editor: Inherit auth from parent, No Auth, Basic Auth, Bearer Token and API Key are edited, saved and applied when sending; other types are shown and kept.
- Adaptive layout: the sidebar sits beside the editor in a wide tool window and above it in a narrow one.
- Send requests from collections (Send button or Ctrl/Cmd+Enter, with Cancel), with a response pane showing status, time, size, body (Pretty/Raw, images) and headers. Requests are sent by the IDE and use its proxy and certificate settings.
- Query params, headers and body fields can be switched off without deleting them; disabled rows are kept in Postman and not sent.
- Body modes none, raw (Text, JSON, XML, HTML, JavaScript), form-data (text fields) and x-www-form-urlencoded can be edited and saved.
- Environments view in the sidebar: create, rename, delete and edit environments and their variables (with secret values), and set the active one per workspace.
- `{{variable}}` resolution from the active environment, collection variables and dynamic variables (`$guid`, `$randomUUID`, `$timestamp`, `$isoTimestamp`, `$randomInt`), with a warning for unresolved ones.

## [0.0.1] - 2024-08-07

### Added

- Initial scaffold created from [IntelliJ Platform Plugin Template](https://github.com/JetBrains/intellij-platform-plugin-template)

[Unreleased]: https://github.com/Artem123456789/postman-plugin/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/Artem123456789/postman-plugin/commits/v0.0.1
