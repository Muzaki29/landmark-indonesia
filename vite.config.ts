import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** The stamp game has a folder under id/ and one under en/, so the server looks for the home page of each language there too. */
function homePages(): Plugin {
  return {
    name: 'home-pages',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') return
      for (const locale of ['id', 'en']) this.emitFile({ type: 'asset', fileName: `${locale}/index.html`, source: page.source })
    },
  }
}

export default defineConfig({
  plugins: [react(), homePages()],
  build: { rolldownOptions: { input: ['index.html', 'id/stempel-tmii/index.html', 'en/tmii-stamps/index.html'] } },
})
