# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"PostmanAgent" is an IntelliJ Platform plugin (Kotlin, JVM 17) with a right-anchored tool window that is a client for the Postman REST API (`https://api.getpostman.com`, `X-Api-Key` header). The user enters an API key on the first page, then browses and manages workspaces → collections → folders → requests and workspaces → environments, edits requests and environments, and sends requests. The UI is a React + TypeScript app (`webui/`) running in JCEF. All Postman calls and the API key stay in Kotlin, which the page reaches over a JSON bridge. It is based on the JetBrains IntelliJ Platform Plugin Template and uses the IntelliJ Platform Gradle Plugin 2.x.

## Commands

```bash
./gradlew buildPlugin          # build distributable zip into build/distributions
./gradlew runIde               # launch a sandbox IDE with the plugin installed
./gradlew test                 # run tests (BasePlatformTestCase / JUnit)
./gradlew test --tests "com.github.artem123456789.postmanplugin.api.PostmanApiClientTest"   # single test class
./gradlew check                # Kotlin tests + web UI tests (vitest) + Kover coverage XML
./gradlew runIde -PwebuiDevUrl=http://localhost:5173   # sandbox IDE loading the UI from the Vite dev server (hot reload)

cd webui && npm run dev        # UI in a normal browser against an in-memory mock backend (bridge/mockBackend.ts)
cd webui && npm test           # vitest only
cd webui && npm run typecheck
./gradlew verifyPlugin         # JetBrains Plugin Verifier against recommended IDEs
./gradlew runIdeForUiTests     # sandbox IDE with robot-server on port 8082 for UI tests
./gradlew publishPlugin        # publish to Marketplace (Stable channel); needs PUBLISH_TOKEN, CERTIFICATE_CHAIN, PRIVATE_KEY, PRIVATE_KEY_PASSWORD env vars
```

## Architecture

Kotlin layers, under `src/main/kotlin/com/github/artem123456789/postmanplugin/`:

- `api/`: `PostmanApiClient` is a blocking `java.net.http` + Gson client (Gson ships with the platform) with no IntelliJ dependencies. It maps non-2xx responses to the `PostmanApiException` subclasses. DTOs are in `api/dto`, all fields nullable.
- `auth/`: `ApiKeyStore` keeps the key in PasswordSafe. `AuthService` (app service) holds the session. `withApi {}` ends the session on a 401. Login and logout go out on the app-level `AuthListener.TOPIC`, always on the EDT.
- `service/`: thin app services (`Workspace/Collection/Folder/Request/EnvironmentService`) that call `AuthService.withApi` and map DTOs to `model/` nodes (`PostmanNode.kt`; `model/CollectionMapper` turns a v2.1 collection into the folder/request tree). `RequestMapper` (pure, tested) maps the request model to `RequestDetails` and back: query params, headers and form fields carry `enabled`, disabled header lines in the `headers` text start with `// `, the body is sent only when it changed, and mode `none` sends an explicit `dataMode: null` (`PostmanApiClient.updateRequest(…, clear)`). `EnvironmentMapper` does environments (`type: secret`) and collection variables. Everything in `api/`, `auth/`, `service/`, `http/` and `bridge/` blocks: never call it on the EDT.
- `http/`: sends the user's own requests. `HttpExecutor` (no IntelliJ deps, tested against a local server) takes an `OutgoingRequest` that the page already resolved, fills in Content-Type/User-Agent/Accept, skips the headers `java.net.http` refuses (reported in `notes`), caps the body at 10 MB, and returns an `HttpResult` (text body, base64 for small images, or size only). A non-2xx status is a result; a failure is `RequestExecutionException` (bridge code `requestFailed`). `HttpExecutorService` uses the IDE's SSL context and default proxy selector and cancels by `sendId` (`RequestCancelledException`, code `cancelled`). It never goes through `AuthService`, so the API key is never sent and a 401 does not log out.
- `bridge/`: the page ↔ Kotlin protocol. `BridgeRouter.dispatch(json)` maps `{id, method, params}` to a `PostmanBackend` call (implemented by `ServicesBackend`) and returns `{id, ok, result | error{code, message}}`. `BridgeJson` writes a `PostmanNode` (including `EnvironmentNode`) with `kind` and `key` fields, reads it back by `kind`, and serializes nulls. Model objects are written as-is; what the page sends back is read into the all-nullable `Bridge*In` classes (`BridgeProtocol.kt`) and checked, because Gson ignores Kotlin defaults and nullability. Methods are namespaced: `auth.*`, `workspaces.*`, `collections.*`, `folders.*`, `requests.*`, `environments.*`, `http.send`/`http.cancel`, `nodes.rename`/`nodes.delete`, and `ui.openUrl` (system browser). To add a method, change `BridgeRouter.handle`, `PostmanBackend` (and `ServicesBackend` in the same file), `webui/src/bridge/types.ts` (`Methods`) and `api/postman.ts`, and add it to `mockBackend.ts`.
- `ui/`: `PostmanToolWindowFactory` (registered in `plugin.xml` as tool window `PostmanAgent`, icon `icons/MyIcons.kt`) creates `web/PostmanWebPanel` (or a "JCEF required" label). The panel serves `https://postmanagent.local/*` from classpath `/web/**` through `WebResourceHandler`, and opens any other navigation in the system browser. On load it injects `window.postmanBridge` (a `JBCefJSQuery`). It runs bridge calls on a pooled thread and answers through `window.__postmanBridgeReceive`. It pushes `auth` events (from `AuthListener`) and `theme` events (`IdeTheme`: `--ide-*` CSS variables, re-sent on LaF changes; applied by `webui/src/state/theme.ts`). The system property `postmanagent.webui.devUrl` (set by `runIde -PwebuiDevUrl=…`) makes it load the UI from the Vite dev server instead.
- API conventions: rename a collection with `PATCH` (never the full `PUT /collections`, which replaces every item). Folder and request `PUT`s behave like PATCH, so only non-null fields get sent. Folder/request endpoints take the bare item `id`. A `uid` is `<ownerId>-<id>`.
- `messages/PostmanBundle.properties` holds only the error texts (`util/Notifications.kt` `userMessage()`, shown by the page as-is) and the JCEF-missing text. All other UI text lives in React.

Web UI (`webui/`, Vite + React 19 + TypeScript, built by `buildWebui` into `build/webui` → jar `/web`):

- `bridge/bridge.ts`: `Bridge` (id → promise correlation, timeouts (`call(…, {timeoutMs})` overrides the 120 s default; `http.send` waits for the request's own timeout), events, with the theme replayed to late listeners). `connectBridge()` waits for the injected transport and, only in dev, falls back to `mockBackend.ts`. `api/postman.ts` holds the typed wrappers.
- `state/treeStore.ts` is a pure reducer: nodes, parent links, children per lazy node, and expanded/selected by key, so expansion survives reloads. `state/useTree.ts` adds loading (with a generation guard per node), auto-loads expanded lazy nodes, and `reload(key, {select, expand})`, which reloads the containing workspace or collection.
- `state/useTree.ts` takes a `ChildrenLoader`: `loadCollectionsTree` (workspaces → collections → folders/requests) or `loadEnvironmentsTree` (workspaces → environments). `Explorer` keeps one tree per sidebar view ("Collections | Environments").
- `state/variables.ts` (pure, tested): `{{var}}` resolution (active environment, then collection variables, then dynamic `$guid`/`$timestamp`/…; nested up to 5 passes) and `buildOutgoing`, which drops disabled rows and resolves the request the page sends to `http.send`. `state/environments.tsx` is a context with the active environment per workspace (localStorage `postmanagent.activeEnvironments`) and cached loaders for environment lists/variables and collection variables; `invalidate()` on Refresh and after edits.
- `state/tabsStore.ts` is a pure reducer for the open tabs (requests and environments; a tab remembers its workspace). A single-click open goes into a Postman-style preview tab that the next one replaces; a double-click or an edit pins it. `state/urlQuery.ts` splits and rebuilds a URL's query for the Params table, textually, so `{{vars}}` survive; only enabled params are in the URL, and `syncParamsFromUrl` keeps the disabled ones in place when the URL is edited.
- `components/`: `App` (restore → `LoginPage` | `Explorer`), `Explorer` (sidebar header, context menus, dialogs, request tabs, resizable split), `tree/TreeView` (keyboard navigation), `RequestTabs`, `RequestDetails` (the Postman-style editor: breadcrumb, environment select, method+URL bar with Send/Save, Params/Headers/Body using `KeyValueTable`, and `ResponseView` below a resizable divider), and `EnvironmentEditor`. The body editor changes and sends only the modes `none`, `raw` (text/JavaScript/JSON/HTML/XML), `urlencoded` and `formdata`; `binary` and `graphql` are shown read-only. `ResponseView` pretty-prints JSON up to 2 MB; status reason phrases come from `state/statusText.ts`, because `java.net.http` doesn't report them. Shared pieces: `Menu` (context and drop-down menus), `Toasts` (`ToastProvider`, which stands in for IDE balloons), `dialogs/` (`Dialog`, `ConfirmDialog`, `NameDialog`, `NewRequestDialog`), `icons.tsx` (inline SVG) and `method.ts` (method labels and colors). `KeyValueTable` options: `toggleable` (enabled checkbox), `secrets` (masked values), `lockedValue` (form-data files), `readOnly`; it places cells by CSS grid areas it sets as custom properties. Every open tab's editor stays mounted and is only hidden, so unsaved edits and the last response survive tab switches.
- Adaptive layout: JCEF has no CSS container queries (they need Chromium 105), so `Explorer` measures itself (`state/useElementSize.ts`, a ResizeObserver) and sets `data-layout="wide"` (≥ 640px: sidebar beside the editor) or `"narrow"` (stacked), plus `data-compact` (< 400px: stacked key/value rows, wrapped request bar). The CSS keys off these attributes.
- `styles/app.css` uses only `var(--ide-*)` for colors and fonts, except the Postman method colors (`--method-*`). The build target is `chrome100`, because the JCEF in 2023.2 is Chromium 104. The CSP meta tag is added only to production builds (see `vite.config.ts`).
- Gradle downloads its own Node (`node { download = true }`, version pinned in `build.gradle.kts`, `npm ci`), so CI needs no setup. `buildWebui` runs `tsc --noEmit` and then `vite build`. `processResources` packs its output, and `check` depends on `testWebui`. `webui/package-lock.json` must be committed.

Tests: `PostmanApiClientTest` and `HttpExecutorTest` (local `HttpServer`), `CollectionMapperTest`, `RequestMapperTest`, `EnvironmentMapperTest`, `BridgeRouterTest`/`BridgeJsonTest` (fake `PostmanBackend`), and `WebResourcesTest` (also checks that the built UI is on the classpath) are plain JUnit. `ApiKeyStoreTest` is a BasePlatformTestCase. The web tests are `webui/src/**/*.test.ts` (vitest, node environment): `bridge`, `treeStore`, `tabsStore`, `urlQuery`, `variables`. Components have no tests.

## Build/release conventions
 
- Plugin metadata lives in `gradle.properties`: `pluginVersion` (SemVer), supported build range `pluginSinceBuild=232`–`pluginUntilBuild=242.*`, target platform `IC 2023.2.7`.
- The Marketplace description is generated from the `<!-- Plugin description -->` … `<!-- Plugin description end -->` block in `README.md` (the build fails if the markers are missing); it overrides the `<description>` in plugin.xml.
- Change notes come from `CHANGELOG.md` (Gradle Changelog Plugin) for the current `pluginVersion`, falling back to `Unreleased`. `publishPlugin` depends on `patchChangelog`.
- CI workflows in `.github/workflows` (build, release, run-ui-tests) are from the template.
