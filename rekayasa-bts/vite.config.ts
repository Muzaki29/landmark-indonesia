import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const root = import.meta.dirname

const SITE = 'https://rekayasalalulintasbtsarirang.landmarkindonesia.web.id'
/** What a shared /en link shows before anything runs. */
const ENGLISH = [
  ['<html lang="id">', '<html lang="en">'],
  ['Rekayasa lalu lintas konser BTS di GBK: peta 3D, CAT tiket, parkir, shuttle', 'BTS at GBK Jakarta: 3D traffic map, ticket categories, parking, shuttle'],
  ['Peta 3D rekayasa lalu lintas konser BTS WORLD TOUR ARIRANG di GBK, 26, 27, dan 29 Desember 2026. Posisi CAT tiket, plaza masuk, ruas yang diatur, 19 titik parkir, bus shuttle, dan 7 jalur alternatif.', 'A 3D map of the traffic plan for the BTS WORLD TOUR ARIRANG concerts at GBK, Jakarta, 26, 27 and 29 December 2026. Ticket categories, entrance plazas, managed roads, 19 parking sites, shuttle buses and 7 detours.'],
  ['content="Rekayasa lalu lintas konser BTS di GBK, dalam peta 3D"', 'content="BTS at GBK Jakarta: the traffic plan on a 3D map"'],
  ['Cek posisi CAT tiket, plaza masuk, parkir, shuttle, dan jalan yang diatur. 26, 27, 29 Desember 2026.', 'Find your ticket category, entrance plaza, parking, shuttle buses and managed roads. 26, 27, 29 December 2026.'],
  [`rel="canonical" href="${SITE}/"`, `rel="canonical" href="${SITE}/en"`],
  [`property="og:url" content="${SITE}/"`, `property="og:url" content="${SITE}/en"`],
  [`${SITE}/og.jpg`, `${SITE}/og-en.jpg`],
]
const english = (): Plugin => ({
  name: 'halaman-inggris',
  apply: 'build',
  closeBundle() {
    let page = readFileSync(resolve(root, 'dist/index.html'), 'utf8')
    for (const [from, to] of ENGLISH) {
      if (!page.includes(from)) throw new Error(`index.html no longer has: ${from}`)
      page = page.replace(from, to)
    }
    writeFileSync(resolve(root, 'dist/en.html'), page)
  },
})

export default defineConfig({
  root,
  plugins: [english()],
  base: '/',
  publicDir: 'public',
  define: { 'import.meta.env.VITE_BAKED_NOISE': '"1"' },
  server: { port: 5190 },
  build: { outDir: resolve(root, 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 1200 },
})
