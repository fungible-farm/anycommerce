import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import wasm from 'vite-plugin-wasm'
import { resolve } from 'path'

// https://vite.dev/config/
// `vite build --mode vega`: one self-contained index.html for the Fire TV Vega WebView
// (file:///pkg/assets). Chromium refuses module scripts, CSS and fetch() from file://, so
// everything — JS chunks, CSS, and the wasm core as a data: URL — is inlined by scripts/inline-html.mjs.
export default defineConfig(({ mode }) => ({
  base: mode === 'vega' ? './' : '/',
  build: mode === 'vega'
    ? { outDir: 'dist-vega', assetsInlineLimit: Number.MAX_SAFE_INTEGER, cssCodeSplit: false,
        rollupOptions: { output: { inlineDynamicImports: true } } }
    : {},
  plugins: [vue(), wasm()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      '@wasm': resolve(__dirname, '../wasm-api/pkg'),
    },
  },
  server: {
    port: 3000,
    // dev + `vite preview` (preview inherits server.proxy): REST storefront API
    proxy: {
      '/storefront': {
        target: process.env.API_UPSTREAM || 'http://localhost:8080',
      },
    },
  },
}))
