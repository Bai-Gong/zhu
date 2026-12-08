import fontkit from '@pdf-lib/fontkit'
import {
  beginText, endText, PDFDocument, rgb, setFillingColor, setFontAndSize, setTextMatrix, showText, type PDFFont,
} from 'pdf-lib'
import { paperColor, paperInk, river } from './artwork'
import { fontFiles } from './fonts'
import type { DocumentLayout, PageLayout, TextRun, Weight } from './layout'
import { unpackWoff } from './woff'

const point = (px: number) => px * 72 / 96
const color = (hex: string) => {
  const packed = Number.parseInt(hex.slice(1), 16)
  return rgb((packed >> 16) / 255, ((packed >> 8) & 255) / 255, (packed & 255) / 255)
}
const ink = Object.fromEntries(Object.entries(paperInk).map(([name, hex]) => [name, color(hex)]))

async function fontData(weight: Weight): Promise<Uint8Array> {
  const response = await fetch(fontFiles[weight])
  if (!response.ok) throw new Error('无法读取随应用安装的中文字库。')
  const buffer = await response.arrayBuffer()
  return typeof DecompressionStream === 'function' ? unpackWoff(buffer) : new Uint8Array(buffer)
}

function mergeRuns(runs: TextRun[]): TextRun[] {
  const result: TextRun[] = []
  for (const run of runs) {
    const previous = result.at(-1)
    if (previous && previous.baseline === run.baseline && previous.weight === run.weight
      && previous.size === run.size && previous.ink === run.ink
      && Math.abs(previous.x + previous.width - run.x) < 0.01) {
      previous.text += run.text
      previous.width += run.width
    } else result.push({ ...run })
  }
  return result
}

export async function makePdf(layout: DocumentLayout, title: string): Promise<Uint8Array> {
  if (layout.overflow) throw new Error('页面内容溢出。请减小字号、行距或页边距。')

  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(title)
  pdf.setCreator('百工·筑')
  pdf.setLanguage('zh-CN')
  const weights = Array.from(new Set(layout.pages.flatMap((page) => page.runs.map((run) => run.weight))))
  const fonts = new Map<Weight, PDFFont>(await Promise.all(weights.map(async (weight) =>
    [weight, await pdf.embedFont(await fontData(weight), {
      subset: true,
      features: { kern: false, liga: false, clig: false },
    })] as const,
  )))
  const supported = new Map(Array.from(fonts, ([weight, font]) => [weight, new Set(font.getCharacterSet())]))
  const missing = new Set<string>()
  for (const page of layout.pages) {
    for (const run of page.runs) {
      const available = supported.get(run.weight)
      for (const character of run.text) {
        if (!available?.has(character.codePointAt(0)!)) missing.add(character)
      }
    }
  }
  if (missing.size > 0) {
    throw new Error(`随应用安装的字体缺少这些字符：${Array.from(missing).slice(0, 8).join(' ')}。请替换后再导出。`)
  }
  for (const page of layout.pages) drawPage(pdf, page, fonts)
  return pdf.save()
}

function drawPage(pdf: PDFDocument, layout: PageLayout, fonts: ReadonlyMap<Weight, PDFFont>) {
  const page = pdf.addPage([point(layout.width), point(layout.height)])
  const y = (fromTop: number) => point(layout.height - fromTop)
  page.drawRectangle({ x: 0, y: 0, width: point(layout.width), height: point(layout.height), color: color(paperColor) })
  for (const rule of layout.rules) {
    page.drawLine({ start: { x: point(rule.x1), y: y(rule.y) }, end: { x: point(rule.x2), y: y(rule.y) },
      color: ink.rule, thickness: 0.56 })
  }
  const art = layout.illustration
  if (art) {
    page.drawRectangle({ x: point(art.x), y: y(art.y + art.height), width: point(art.width), height: point(art.height), color: color(river.background) })
    const radius = art.width * river.sun.size / 2
    page.drawCircle({ x: point(art.x + art.width * river.sun.x), y: y(art.y + art.height * river.sun.y),
      size: point(radius), color: color(river.sun.color) })
    for (const { points, color: fill } of river.layers) {
      const path = points.map(([x, y], index) => `${index ? 'L' : 'M'} ${point(x * art.width)} ${point(y * art.height)}`).join(' ') + ' Z'
      page.drawSvgPath(path, { x: point(art.x), y: y(art.y), color: color(fill) })
    }
    for (const [x, v, length] of river.ripples) {
      page.drawLine({ start: { x: point(art.x + x * art.width), y: y(art.y + v * art.height) },
        end: { x: point(art.x + (x + length) * art.width), y: y(art.y + v * art.height) },
        color: color('#b6c2aa'), thickness: 0.55 })
    }
  }
  const fontKeys = new Map(Array.from(fonts, ([weight, font]) => [weight, page.node.newFontDictionary(font.name, font.ref)]))
  // Keep the page in a single PDF text object so selecting a sentence doesn't
  // treat every Chinese character or separately colored run as a new line.
  page.pushOperators(beginText())
  for (const run of mergeRuns(layout.runs)) {
    const font = fonts.get(run.weight)
    const key = fontKeys.get(run.weight)
    if (!font || !key) continue
    page.pushOperators(setFontAndSize(key, point(run.size)), setFillingColor(ink[run.ink]),
      setTextMatrix(1, 0, 0, 1, point(run.x), y(run.baseline)), showText(font.encodeText(run.text)))
  }
  page.pushOperators(endText())
}
