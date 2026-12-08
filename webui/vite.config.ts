import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Content-Security-Policy for the bundled page only: the dev server needs inline scripts and a
 * websocket for hot reload, which this policy would block.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ');
  return {
    name: 'postmanagent-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  // Relative asset URLs: the plugin serves the build from https://postmanagent.local/.
  base: './',
  build: {
    // Gradle copies this folder into the plugin jar under /web (see build.gradle.kts).
    outDir: '../build/webui',
    emptyOutDir: true,
    sourcemap: false,
    // IntelliJ 2023.2 ships JCEF based on Chromium 104.
    target: 'chrome100',
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
