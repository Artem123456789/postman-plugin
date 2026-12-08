package com.github.artem123456789.postmanplugin.ui

import com.github.artem123456789.postmanplugin.PostmanBundle.message
import com.github.artem123456789.postmanplugin.ui.web.PostmanWebPanel
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.ui.components.JBLabel
import com.intellij.ui.jcef.JBCefApp
import com.intellij.util.ui.JBUI
import javax.swing.SwingConstants

class PostmanToolWindowFactory : ToolWindowFactory, DumbAware {

    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val contentFactory = toolWindow.contentManager.factory
        val content = if (JBCefApp.isSupported()) {
            val panel = PostmanWebPanel()
            contentFactory.createContent(panel, "", false).also { it.setDisposer(panel) }
        } else {
            val label = JBLabel(message("jcef.unsupported"), SwingConstants.CENTER).apply {
                border = JBUI.Borders.empty(16)
            }
            contentFactory.createContent(label, "", false)
        }
        toolWindow.contentManager.addContent(content)
    }

    override fun shouldBeAvailable(project: Project) = true
}
