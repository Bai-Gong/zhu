import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'

// The PDF subset encoder can shorten a TrueType location table. Even
// source offsets prevent that conversion from shifting or dropping glyphs.
for (const face of ['Regular', 'Bold']) {
  const font = await readFile(new URL(`../src/assets/ZhuSerif-${face}.woff`, import.meta.url))
  assert.equal(font.toString('ascii', 0, 4), 'wOFF')
  const count = font.readUInt16BE(12)
  const tables = new Map()
  for (let offset = 44; offset < 44 + 20 * count; offset += 20) {
    const name = font.toString('ascii', offset, offset + 4)
    const start = font.readUInt32BE(offset + 4)
    const packedLength = font.readUInt32BE(offset + 8)
    const bytes = font.subarray(start, start + packedLength)
    tables.set(name, packedLength < font.readUInt32BE(offset + 12) ? inflateSync(bytes) : bytes)
  }
  const short = tables.get('head').readInt16BE(50) === 0
  const offsets = tables.get('loca')
  if (!short) {
    for (let at = 0; at < offsets.length; at += 4) {
      assert.equal(offsets.readUInt32BE(at) % 2, 0, `${face} glyph ${at / 4} has an unaligned offset`)
    }
  }
  console.log(`Zhu Serif ${face}: PDF glyph offsets are aligned.`)
}
