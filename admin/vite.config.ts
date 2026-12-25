import { defineConfig, type Connect, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'
import wasm from 'vite-plugin-wasm'
import { resolve } from 'path'

/** Entra returns to the registered `/admin?code&state`; vite only serves `/admin/`. A live host needs the same. */
const slash: Connect.NextHandleFunction = (req, res, next) => {
  if (!/^\/admin(\?|$)/.test(req.url ?? '')) return next()
  res.writeHead(302, { location: req.url!.replace('/admin', '/admin/') }).end()
}
const adminSlash: Plugin = {
  name: 'admin-slash',
  configureServer: (s) => void s.middlewares.use(slash),
  configurePreviewServer: (s) => void s.middlewares.use(slash),
}

export default defineConfig({
  base: '/admin/',
  plugins: [
    adminSlash,
    vue(),
    // icons are bundled: the admin asks no third party for anything but the staff sign-in
    ui({
      ui: {
        colors: { primary: 'indigo', neutral: 'slate' },
        // the stock hover fades the button until its label is below WCAG AA contrast
        button: { compoundVariants: [{ color: 'primary', variant: 'solid', class: 'hover:bg-indigo-700 active:bg-indigo-700 dark:hover:bg-indigo-300 dark:active:bg-indigo-300' }] },
        // so does the stock placeholder color
        selectMenu: { slots: { placeholder: 'text-muted' } },
      },
      icon: { clientBundle: { scan: { globInclude: ['src/**/*.{vue,ts}'] } } },
    }),
    wasm(),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      '@wasm': resolve(__dirname, '../wasm-api/pkg'),
    },
  },
  server: {
    port: 3001,
    fs: { allow: ['..'] }, // the wasm package sits beside this app
    // dev + `vite preview` (preview inherits server.proxy)
    // `/media`: images of an API that keeps files itself
    proxy: Object.fromEntries(['/admin/api', '/media'].map((p) => [p, { target: process.env.API_UPSTREAM || 'http://localhost:8080' }])),
  },
})
