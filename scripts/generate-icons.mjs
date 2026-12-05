// Regenerates every STEW logo asset from design/stew-logo-source.jpg.  Usage: node scripts/generate-icons.mjs
// The dark bowl is lifted out of the source as an alpha mask and placed on the same teal-to-green
// gradient, so corners are truly transparent and Android/iOS icons can be full-bleed.
import sharp from 'sharp'
import fs from 'node:fs'

const SRC = 'design/stew-logo-source.jpg'
const TILE = { x: 155, y: 138, size: 950 } // rounded square inside the source image
const MARK = { left: 305, top: 245, width: 665, height: 695 } // bowl + steam
const INK = [1, 28, 23] // #011c17
const GRAD = '<linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#00cff1"/><stop offset="1" stop-color="#4af78e"/></linearGradient>'
const RADIUS = 0.263 // corner radius as a fraction of the tile

const { data, info } = await sharp(SRC).extract(MARK).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const rgba = Buffer.alloc(info.width * info.height * 4)
for (let i = 0; i < info.width * info.height; i++) {
  const g = data[i * info.channels + 1] // green channel: ~28 on the mark, 200+ on the background
  const a = Math.max(0, Math.min(1, (185 - g) / (185 - 45)))
  rgba.set([...INK, Math.round(a * 255)], i * 4)
}
const mark = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()

/** size px; rounded corners or full bleed; scale = mark width relative to the original proportion */
async function icon(size, { rounded = true, scale = 1 } = {}) {
  const k = (size / TILE.size) * scale
  const w = Math.round(MARK.width * k), h = Math.round(MARK.height * k)
  // keep the source's placement relative to the tile centre
  const cx = (MARK.left + MARK.width / 2 - (TILE.x + TILE.size / 2)) * k
  const cy = (MARK.top + MARK.height / 2 - (TILE.y + TILE.size / 2)) * k
  const rx = rounded ? size * RADIUS : 0
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs>${GRAD}</defs><rect width="${size}" height="${size}" rx="${rx}" fill="url(#g)"/></svg>`)
  return sharp(bg)
    .composite([{ input: await sharp(mark).resize(w, h).toBuffer(), left: Math.round(size / 2 + cx - w / 2), top: Math.round(size / 2 + cy - h / 2) }])
    .png({ compressionLevel: 9, palette: size <= 192, quality: 95 })
    .toBuffer()
}

/** Minimal ICO container with PNG entries. */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(([size, buf], i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size, e); head.writeUInt8(size, e + 1)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(offset, e + 12)
    offset += buf.length
  })
  return Buffer.concat([head, ...pngs.map((p) => p[1])])
}

const out = (name, buf) => { fs.writeFileSync('public/' + name, buf); console.log(name.padEnd(30), buf.length, 'bytes') }
out('stew-logo.png', await icon(112)) // header logo (36px shown at up to 3x)
out('pwa-64x64.png', await icon(64))
out('pwa-192x192.png', await icon(192))
out('pwa-512x512.png', await icon(512))
out('maskable-icon-512x512.png', await icon(512, { rounded: false, scale: 0.88 }))
out('apple-touch-icon-180x180.png', await icon(180, { rounded: false }))
out('favicon.ico', ico(await Promise.all([16, 32, 48].map(async (s) => [s, await icon(s)]))))
const fav = await icon(96)
out('favicon.svg', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/png;base64,${fav.toString('base64')}"/></svg>\n`))
