interface WoffTable {
  tag: number
  offset: number
  compressedLength: number
  length: number
  checksum: number
}

const aligned = (bytes: number) => Math.ceil(bytes / 4) * 4
const invalid = () => new Error('随应用安装的中文字库格式不完整。')

async function readTable(buffer: ArrayBuffer, table: WoffTable): Promise<Uint8Array> {
  const slice = new Uint8Array(buffer, table.offset, table.compressedLength)
  if (table.compressedLength === table.length) return slice
  const compressed = new Response(slice).body
  if (!compressed) throw invalid()
  const read = await new Response(compressed.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
  if (read.byteLength !== table.length) throw invalid()
  return new Uint8Array(read)
}

/** Unpack a bundled WOFF to SFNT once; fontkit otherwise repeatedly inflates the glyph table. */
export async function unpackWoff(buffer: ArrayBuffer): Promise<Uint8Array> {
  const input = new DataView(buffer)
  if (input.byteLength < 44 || input.getUint32(0) !== 0x774f4646 || input.getUint32(8) !== input.byteLength) throw invalid()
  const tablesCount = input.getUint16(12)
  const directoryEnd = 44 + 20 * tablesCount
  if (!tablesCount || directoryEnd > input.byteLength) throw invalid()

  const tables = Array.from({ length: tablesCount }, (_, index) => {
    const at = 44 + index * 20
    const table: WoffTable = {
      tag: input.getUint32(at),
      offset: input.getUint32(at + 4),
      compressedLength: input.getUint32(at + 8),
      length: input.getUint32(at + 12),
      checksum: input.getUint32(at + 16),
    }
    if (table.offset < directoryEnd || table.offset + table.compressedLength > input.byteLength
      || table.compressedLength > table.length) throw invalid()
    return table
  })

  let position = 12 + 16 * tablesCount
  const outputLength = position + tables.reduce((size, table) => size + aligned(table.length), 0)
  if (outputLength !== input.getUint32(16)) throw invalid()
  const output = new Uint8Array(outputLength)
  const data = new DataView(output.buffer)
  const selector = Math.floor(Math.log2(tablesCount))
  const range = 16 * 2 ** selector
  data.setUint32(0, input.getUint32(4))
  data.setUint16(4, tablesCount)
  data.setUint16(6, range)
  data.setUint16(8, selector)
  data.setUint16(10, 16 * tablesCount - range)

  const unpacked = await Promise.all(tables.map((table) => readTable(buffer, table)))
  let checksumOffset: number | undefined
  for (const [index, table] of tables.entries()) {
    const at = 12 + index * 16
    data.setUint32(at, table.tag)
    data.setUint32(at + 4, table.checksum)
    data.setUint32(at + 8, position)
    data.setUint32(at + 12, table.length)
    output.set(unpacked[index], position)
    if (table.tag === 0x68656164 && table.length >= 12) checksumOffset = position + 8
    position += aligned(table.length)
  }
  if (checksumOffset === undefined) throw invalid()
  data.setUint32(checksumOffset, 0)
  let checksum = 0
  for (let offset = 0; offset < outputLength; offset += 4) checksum = (checksum + data.getUint32(offset)) >>> 0
  data.setUint32(checksumOffset, (0xb1b0afba - checksum) >>> 0)
  return output
}
