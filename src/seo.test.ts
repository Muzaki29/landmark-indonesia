import { describe, expect, it } from 'vitest'
import { provinces } from './data/heritage'
import robots from '../public/robots.txt?raw'
import sitemap from '../public/sitemap.xml?raw'
import englishPage from '../en/tmii-stamps/index.html?raw'
import indonesianPage from '../id/stempel-tmii/index.html?raw'
import { SITEMAP_PATHS } from './routing'
import { createGameMetadata, createPageMetadata, SITE_URL } from './seo'

describe('public metadata', () => {
  it('generates localized canonical, alternate, Open Graph image, and structured data', () => {
    const metadata = createPageMetadata({ locale: 'id', entered: true, provinceId: 'province-jakarta', panel: 'archive' }, provinces[0])
    expect(metadata.canonical).toBe(`${SITE_URL}/id/jakarta/monumen-nasional/arsip`)
    expect(metadata.alternateEn).toBe(`${SITE_URL}/en/jakarta/national-monument/archive`)
    expect(metadata.image).toBe(`${SITE_URL}/og/monas-id.png`)
    expect(JSON.stringify(metadata.structuredData)).toContain('TouristAttraction')
  })

  it('uses landmark-specific metadata', () => {
    const titles = provinces.map((province) => createPageMetadata({ locale: 'en', entered: true, provinceId: province.id, panel: null }, province).title)
    expect(new Set(titles).size).toBe(3)
  })

  it('describes the stamp game in both languages', () => {
    const [indonesian, english] = [createGameMetadata('id'), createGameMetadata('en')]
    expect(indonesian.canonical).toBe(`${SITE_URL}/id/stempel-tmii/`)
    expect(indonesian.alternateEn).toBe(english.canonical)
    expect(indonesian.title).not.toBe(english.title)
    expect(english.image).toBe(`${SITE_URL}/og/tmii-stamps-en.jpg`)
  })

  it.each([['id', indonesianPage], ['en', englishPage]] as const)('gives link previews the same texts as the %s game', (locale, page) => {
    const metadata = createGameMetadata(locale)
    expect(page).toContain(`<title>${metadata.title}</title>`)
    for (const text of [metadata.title, metadata.description, metadata.canonical, metadata.image]) expect(page).toContain(`content="${text}"`)
    expect(page).toContain(`<link rel="canonical" href="${metadata.canonical}" />`)
    expect(page).toContain(`hreflang="en" href="${metadata.alternateEn}"`)
  })

  it('tells search engines the address the site is on', () => {
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`)
    for (const path of SITEMAP_PATHS) expect(sitemap).toContain(`<loc>${SITE_URL}${path}</loc>`)
  })
})
