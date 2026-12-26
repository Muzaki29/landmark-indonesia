import { createReadStream, existsSync } from 'node:fs'
import { join, normalize, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const root = import.meta.dirname
const data = resolve(root, '../artifacts/film')

/** City files are large and generated, so they are served from artifacts instead of being bundled. */
const cityData: Plugin = {
  name: 'city-data',
  configureServer(server) {
    server.middlewares.use('/data', (req, res, next) => {
      const file = join(data, normalize(decodeURIComponent((req.url ?? '').split('?')[0])))
      if (!file.startsWith(data) || !existsSync(file)) return next()
      if (file.endsWith('.json')) res.setHeader('Content-Type', 'application/json')
      createReadStream(file).pipe(res)
    })
  },
}

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  plugins: [cityData],
  server: { port: 5180 },
  build: { outDir: resolve(data, 'app'), emptyOutDir: true, chunkSizeWarningLimit: 2000 },
})
