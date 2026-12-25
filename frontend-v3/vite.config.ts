import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import wasm from 'vite-plugin-wasm'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'path'

// https://vite.dev/config/
// `vite build --mode vega`: one self-contained dist-vega/index.html for the Fire TV Vega WebView
// (file:///pkg/assets). Chromium refuses module scripts, CSS and fetch() from file://, so
// vite-plugin-singlefile inlines JS and CSS, and the wasm core rides along as a data: URL
// (assetsInlineLimit is raised by the plugin; vite-plugin-wasm instantiates data: URLs).
export default defineConfig(({ mode }) => ({
  base: mode === 'vega' ? './' : '/',
  build: mode === 'vega' ? { outDir: 'dist-vega' } : {},
  plugins: [vue(), wasm(), ...(mode === 'vega' ? [viteSingleFile({ removeViteModuleLoader: true })] : [])],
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
