import serifRegular from './assets/ZhuSerif-Regular.woff?url'
import serifBold from './assets/ZhuSerif-Bold.woff?url'
import type { Measure, Measurement, Weight } from './layout'

export const fontFamily = 'Zhu Serif'
export const fontFiles: Record<Weight, string> = { 400: serifRegular, 700: serifBold }

export function loadTypesettingFonts(): Promise<FontFace[][]> {
  return Promise.all([document.fonts.load('400 16px "Zhu Serif"', '河岸Banks'), document.fonts.load('700 16px "Zhu Serif"', '河岸Banks')])
}

export function createMeasure(): Measure {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) throw new Error('排版测量不可用。')
  context.fontKerning = 'none'
  const cache = new Map<string, Measurement>()
  return (text, size, weight) => {
    const key = `${weight} ${size} ${text}`
    const previous = cache.get(key)
    if (previous) return previous
    context.font = `${weight} ${size}px "${fontFamily}"`
    const metrics = context.measureText(text)
    const result = {
      width: metrics.width,
      ascent: metrics.fontBoundingBoxAscent ?? size * 1.1,
      descent: metrics.fontBoundingBoxDescent ?? size * 0.3,
    }
    if (cache.size > 4_096) cache.clear()
    cache.set(key, result)
    return result
  }
}
