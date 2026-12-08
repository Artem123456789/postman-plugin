package com.github.artem123456789.postmanplugin.ui.web

import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.ui.JBColor
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.Color

/**
 * The current IDE Look and Feel as CSS custom properties (`--ide-*`), so the web UI matches light
 * and dark themes. webui/src/styles/app.css uses only these variables for colors and fonts.
 */
object IdeTheme {

    data class Theme(val dark: Boolean, val vars: Map<String, String>)

    fun current(): Theme {
        val font = UIUtil.getLabelFont()
        val editorFont = EditorColorsManager.getInstance().globalScheme.editorFontName
        val vars = linkedMapOf(
            "--ide-bg" to css(UIUtil.getPanelBackground()),
            "--ide-fg" to css(UIUtil.getLabelForeground()),
            "--ide-fg-muted" to css(UIUtil.getContextHelpForeground()),
            "--ide-border" to css(JBColor.border()),
            "--ide-input-bg" to css(UIUtil.getTextFieldBackground()),
            "--ide-input-fg" to css(UIUtil.getTextFieldForeground()),
            "--ide-selection-bg" to css(UIUtil.getListSelectionBackground(true)),
            "--ide-selection-fg" to css(UIUtil.getListSelectionForeground(true)),
            "--ide-selection-inactive-bg" to css(UIUtil.getListSelectionBackground(false)),
            "--ide-hover-bg" to css(JBUI.CurrentTheme.List.Hover.background(true)),
            "--ide-accent" to css(JBUI.CurrentTheme.Focus.focusColor()),
            "--ide-link" to css(JBUI.CurrentTheme.Link.Foreground.ENABLED),
            "--ide-error" to css(UIUtil.getErrorForeground()),
            "--ide-font-family" to "\"${font.family}\", system-ui, sans-serif",
            "--ide-font-size" to "${font.size}px",
            "--ide-mono-font-family" to "\"$editorFont\", ui-monospace, monospace",
        )
        return Theme(dark = !JBColor.isBright(), vars = vars)
    }

    private fun css(color: Color): String =
        if (color.alpha == 255) {
            String.format("#%02x%02x%02x", color.red, color.green, color.blue)
        } else {
            "rgba(${color.red}, ${color.green}, ${color.blue}, ${"%.3f".format(java.util.Locale.ROOT, color.alpha / 255.0)})"
        }
}
