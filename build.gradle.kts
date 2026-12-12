import com.github.gradle.node.npm.task.NpmTask
import org.jetbrains.changelog.Changelog
import org.jetbrains.changelog.markdownToHTML
import org.jetbrains.intellij.platform.gradle.Constants.Constraints
import org.jetbrains.intellij.platform.gradle.TestFrameworkType

plugins {
    id("java") // Java support
    alias(libs.plugins.kotlin) // Kotlin support
    alias(libs.plugins.intelliJPlatform) // IntelliJ Platform Gradle Plugin
    alias(libs.plugins.changelog) // Gradle Changelog Plugin
    alias(libs.plugins.qodana) // Gradle Qodana Plugin
    alias(libs.plugins.kover) // Gradle Kover Plugin
    alias(libs.plugins.node) // Node.js/npm for the web UI in webui/
}

group = providers.gradleProperty("pluginGroup").get()
version = providers.gradleProperty("pluginVersion").get()

// Set the JVM language level used to build the project.
kotlin {
    jvmToolchain(17)
    compilerOptions {
        // The IDE supplies the Kotlin stdlib at runtime (kotlin.stdlib.default.dependency = false),
        // and 2023.3, the oldest supported IDE, bundles Kotlin 1.9: don't use newer stdlib APIs.
        apiVersion = org.jetbrains.kotlin.gradle.dsl.KotlinVersion.KOTLIN_1_9
        // Don't compile stubs for interface default methods into our classes: for PostmanToolWindowFactory they would
        // override the platform's deprecated and internal ToolWindowFactory methods (Plugin Verifier warnings).
        jvmDefault = org.jetbrains.kotlin.gradle.dsl.JvmDefaultMode.NO_COMPATIBILITY
    }
}

// Configure project's dependencies
repositories {
    mavenCentral()

    // IntelliJ Platform Gradle Plugin Repositories Extension - read more: https://plugins.jetbrains.com/docs/intellij/tools-intellij-platform-gradle-plugin-repositories-extension.html
    intellijPlatform {
        defaultRepositories()
    }
}

// Dependencies are managed with Gradle version catalog - read more: https://docs.gradle.org/current/userguide/platforms.html#sub:version-catalog
dependencies {
    testImplementation(libs.junit)

    // IntelliJ Platform Gradle Plugin Dependencies Extension - read more: https://plugins.jetbrains.com/docs/intellij/tools-intellij-platform-gradle-plugin-dependencies-extension.html
    intellijPlatform {
        create(providers.gradleProperty("platformType"), providers.gradleProperty("platformVersion"))

        // Plugin Dependencies. Uses `platformBundledPlugins` property from the gradle.properties file for bundled IntelliJ Platform plugins.
        bundledPlugins(providers.gradleProperty("platformBundledPlugins").map { it.split(',') })

        // Plugin Dependencies. Uses `platformPlugins` property from the gradle.properties file for plugin from JetBrains Marketplace.
        plugins(providers.gradleProperty("platformPlugins").map { it.split(',') })

        pluginVerifier()
        zipSigner()
        testFramework(TestFrameworkType.Platform)
    }
}

// Configure IntelliJ Platform Gradle Plugin - read more: https://plugins.jetbrains.com/docs/intellij/tools-intellij-platform-gradle-plugin-extension.html
intellijPlatform {
    pluginConfiguration {
        version = providers.gradleProperty("pluginVersion")

        // Extract the <!-- Plugin description --> section from README.md and provide for the plugin's manifest
        description = providers.fileContents(layout.projectDirectory.file("README.md")).asText.map {
            val start = "<!-- Plugin description -->"
            val end = "<!-- Plugin description end -->"

            with(it.lines()) {
                if (!containsAll(listOf(start, end))) {
                    throw GradleException("Plugin description section not found in README.md:\n$start ... $end")
                }
                subList(indexOf(start) + 1, indexOf(end)).joinToString("\n").let(::markdownToHTML)
            }
        }

        val changelog = project.changelog // local variable for configuration cache compatibility
        // Get the latest available change notes from the changelog file
        changeNotes = providers.gradleProperty("pluginVersion").map { pluginVersion ->
            with(changelog) {
                renderItem(
                    (getOrNull(pluginVersion) ?: getUnreleased())
                        .withHeader(false)
                        .withEmptySections(false),
                    Changelog.OutputType.HTML,
                )
            }
        }

        ideaVersion {
            sinceBuild = providers.gradleProperty("pluginSinceBuild")
            // No until-build, so newer IDEs can install the plugin.
            untilBuild = provider { null }
        }
    }

    signing {
        certificateChain = providers.environmentVariable("CERTIFICATE_CHAIN")
        privateKey = providers.environmentVariable("PRIVATE_KEY")
        password = providers.environmentVariable("PRIVATE_KEY_PASSWORD")
    }

    publishing {
        token = providers.environmentVariable("PUBLISH_TOKEN")
        // The pluginVersion is based on the SemVer (https://semver.org) and supports pre-release labels, like 2.1.7-alpha.3
        // Specify pre-release label to publish the plugin in a custom Release Channel automatically. Read more:
        // https://plugins.jetbrains.com/docs/intellij/deployment.html#specifying-a-release-channel
        channels = providers.gradleProperty("pluginVersion").map { listOf(it.substringAfter('-', "").substringBefore('.').ifEmpty { "default" }) }
    }

    pluginVerification {
        ides {
            recommended()
        }
    }
}

// Configure Gradle Changelog Plugin - read more: https://github.com/JetBrains/gradle-changelog-plugin
changelog {
    groups.empty()
    repositoryUrl = providers.gradleProperty("pluginRepositoryUrl")
}

// Configure Gradle Kover Plugin - read more: https://github.com/Kotlin/kotlinx-kover#configuration
kover {
    reports {
        total {
            xml {
                onCheck = true
            }
        }
    }
}

// Web UI (webui/, Vite + React + TypeScript). Gradle downloads its own Node.js, so no local install is needed.
node {
    download = true
    version = "26.14.0"
    npmInstallCommand = "ci"
    nodeProjectDir = file("webui")
}

val webuiInputs = listOf("src", "index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts")
    .map { "webui/$it" }

val buildWebui = tasks.register<NpmTask>("buildWebui") {
    description = "Type-checks and bundles the web UI into build/webui."
    group = "build"
    dependsOn(tasks.npmInstall)
    args = listOf("run", "build")
    inputs.files(webuiInputs).withPropertyName("webuiSources")
    outputs.dir(layout.buildDirectory.dir("webui"))
}

val testWebui = tasks.register<NpmTask>("testWebui") {
    description = "Runs the web UI unit tests (vitest)."
    group = "verification"
    dependsOn(tasks.npmInstall)
    args = listOf("run", "test")
    inputs.files(webuiInputs).withPropertyName("webuiSources")
    // A stamp file makes the task up to date while the sources are unchanged.
    val stamp = layout.buildDirectory.file("webui-test.stamp")
    outputs.file(stamp)
    doLast { stamp.get().asFile.writeText("ok") }
}

// The IntelliJ Platform Gradle Plugin registers a testUi task (IDE Starter UI tests) whose libraries exist only for
// 2026.2 (262) IDEs and newer, not for the 2023.3 platform this plugin builds against. There are no UI tests in
// src/testUi, so give that source set no dependencies and skip the task.
configurations.matching { it.name == "testUiImplementation" }.configureEach {
    withDependencies { clear() }
}

tasks {
    named("testUi") {
        enabled = false
    }

    wrapper {
        gradleVersion = providers.gradleProperty("gradleVersion").get()
    }

    processResources {
        // Served by ui/web/WebResourceHandler from /web on the classpath.
        from(buildWebui) {
            into("web")
        }
    }

    check {
        dependsOn(testWebui)
    }

    runIde {
        // ./gradlew runIde -PwebuiDevUrl=http://localhost:5173 loads the UI from `npm run dev` (hot reload).
        providers.gradleProperty("webuiDevUrl").orNull?.let { jvmArgs("-Dpostmanagent.webui.devUrl=$it") }
    }

    publishPlugin {
//        token.set()
        channels.set(listOf("Stable"))
        dependsOn(patchChangelog)
    }
}

intellijPlatformTesting.runIde.register("runIdeForUiTests") {
    task {
        jvmArgumentProviders += CommandLineArgumentProvider {
            listOf(
                "-Drobot-server.port=8082",
                "-Dide.mac.message.dialogs.as.sheets=false",
                "-Djb.privacy.policy.text=<!--999.999-->",
                "-Djb.consents.confirmation.enabled=false",
            )
        }
    }

    plugins {
        robotServerPlugin(Constraints.LATEST_VERSION)
    }
}
