import { describe, expect, it } from 'vitest'
import { unpackWoff } from './woff'

describe('PDF font preparation', () => {
  it('expands compressed WOFF tables into a checksummed TrueType font', async () => {
    const original = new Uint8Array(96).fill(0x28)
    const stream = new Response(original).body!
    const packed = new Uint8Array(await new Response(stream.pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
    const input = new Uint8Array(64 + packed.length)
    const view = new DataView(input.buffer)
    view.setUint32(0, 0x774f4646)
    view.setUint32(4, 0x00010000)
    view.setUint32(8, input.length)
    view.setUint16(12, 1)
    view.setUint32(16, 28 + original.length)
    view.setUint32(44, 0x68656164)
    view.setUint32(48, 64)
    view.setUint32(52, packed.length)
    view.setUint32(56, original.length)
    input.set(packed, 64)

    const unpacked = await unpackWoff(input.buffer)
    const result = new DataView(unpacked.buffer, unpacked.byteOffset, unpacked.byteLength)
    expect(result.getUint32(0)).toBe(0x00010000)
    expect(result.getUint32(12)).toBe(0x68656164)
    expect(unpacked.slice(40)).toEqual(original.slice(12))
    let checksum = 0
    for (let offset = 0; offset < result.byteLength; offset += 4) checksum = (checksum + result.getUint32(offset)) >>> 0
    expect(checksum).toBe(0xb1b0afba)
  })

  it('rejects an incomplete font before preparing the export', async () => {
    await expect(unpackWoff(new ArrayBuffer(40))).rejects.toThrow('中文字库格式不完整')
  })
})
