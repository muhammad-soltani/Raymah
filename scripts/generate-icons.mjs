#!/usr/bin/env node
/**
 * Builds the favicon set from the logo's flower emblem (public/logo.jpg):
 *   favicon.ico (16/32/48), apple-touch-icon.png (180), icon-192.png, icon-512.png.
 * The logo's hairline strokes vanish at tab size, so small icons use thickened lines.
 *   node scripts/generate-icons.mjs
 */
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const SOURCE = 'public/logo.jpg'
const CROP = { left: 415, top: 205, width: 470, height: 470 } // flower + moon, no lettering
const INK = { r: 0xA8, g: 0x5D, b: 0x68 } // brand rose
const BG = { r: 0xFB, g: 0xE4, b: 0xE6 } // blush, as in the logo

const { data: grey, info } = await sharp(SOURCE).extract(CROP).greyscale().raw().toBuffer({ resolveWithObject: true })
const { width: W, height: H } = info
const background = grey.reduce((m, v) => (v > m ? v : m), 0)
const isLine = new Uint8Array(W * H).map((_, i) => (background - grey[i] > 40 ? 1 : 0))

/** Emblem redrawn in brand colours with strokes dilated by `radius` px (at 470px). */
async function emblem(radius) {
  const mask = Buffer.alloc(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let hit = false
      for (let dy = -radius; dy <= radius && !hit; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx, yy = y + dy
          if (dx * dx + dy * dy <= radius * radius && xx >= 0 && yy >= 0 && xx < W && yy < H && isLine[yy * W + xx]) { hit = true; break }
        }
      }
      mask[y * W + x] = hit ? 255 : 0
    }
  }
  const ink = await sharp({ create: { width: W, height: H, channels: 3, background: INK } })
    .joinChannel(mask, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer()
  return sharp({ create: { width: W, height: H, channels: 3, background: BG } }).composite([{ input: ink }]).png().toBuffer()
}

/** Square icon with the emblem centred on the blush background and some breathing room. */
async function icon(art, size, padding) {
  const inner = Math.round(size * (1 - 2 * padding))
  const glyph = await sharp(art).resize(inner, inner).png().toBuffer()
  return sharp({ create: { width: size, height: size, channels: 3, background: BG } })
    .composite([{ input: glyph, gravity: 'centre' }]).png().toBuffer()
}

/** ICO container holding PNG images (supported by all current browsers). */
function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const entries = images.map(({ size, png }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0); e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12)
    offset += png.length
    return e
  })
  return Buffer.concat([header, ...entries, ...images.map(i => i.png)])
}

const bold = await emblem(7) // tab sizes
const medium = await emblem(4) // 48px
const fine = await emblem(2) // home-screen sizes keep the drawing's delicacy

const favicon = ico([
  { size: 16, png: await icon(bold, 16, 0.02) },
  { size: 32, png: await icon(bold, 32, 0.03) },
  { size: 48, png: await icon(medium, 48, 0.04) },
])
writeFileSync('public/favicon.ico', favicon)
writeFileSync('public/apple-touch-icon.png', await icon(fine, 180, 0.1))
writeFileSync('public/icon-192.png', await icon(fine, 192, 0.1))
// 512 doubles as a "maskable" icon: keep the art inside the central safe zone.
writeFileSync('public/icon-512.png', await icon(fine, 512, 0.16))
console.log(`favicon.ico ${favicon.length} B, apple-touch-icon.png, icon-192.png, icon-512.png written`)
