export type TextField = 'running' | 'title' | 'subtitle' | 'body'
export type Cover = 'A5' | 'A4'

export interface Manuscript {
  version: 1
  name: string
  running: string
  title: string
  subtitle: string
  body: string
  paper: Cover
  marginMm: number
  sizePt: number
  leading: number
  gridMm: number
  autoSpacing: boolean
  emphasizeLatin: boolean
  includeRiver: boolean
  showGrid: boolean
}

export const pageFormats = { A5: [148, 210], A4: [210, 297] } as const
export const manuscriptBodyLimit = 8_000
export const mm = (value: number) => value * 96 / 25.4
export const pt = (value: number) => value * 96 / 72

export const sample: Manuscript = {
  version: 1,
  name: '沿河散步手册',
  running: '沿河散步手册',
  title: '河边的早晨',
  subtitle: 'MORNINGS AT THE WATER',
  body: '沿着石阶下去，河水比街道先亮起来。在North Bank的老码头，第一班渡船从对岸出发，船尾的波纹慢慢把天空分成两半。\n\n从东门前往水闸，步行约45分钟。请留意「坡道与河岸之间」的低栏杆，雨后经过时尽量走内侧。',
  paper: 'A5',
  marginMm: 12,
  sizePt: 11,
  leading: 1.65,
  gridMm: 5,
  autoSpacing: true,
  emphasizeLatin: true,
  includeRiver: true,
  showGrid: false,
}

const numberIn = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function parseManuscript(text: string): Manuscript {
  const result: unknown = JSON.parse(text)
  if (!result || typeof result !== 'object') throw new Error('无法读取筑工程。')
  const source = result as Partial<Manuscript>
  const { name, running, title, subtitle, body } = source
  if (source.version !== 1 || typeof name !== 'string'
    || typeof running !== 'string' || typeof title !== 'string'
    || typeof subtitle !== 'string' || typeof body !== 'string') {
    throw new Error('筑工程的文字或版本信息不完整。')
  }
  if (name.length > 64 || running.length > 200 || title.length > 200 || subtitle.length > 200 || body.length > manuscriptBodyLimit) {
    throw new Error('工程中的文字超过当前支持的长度。')
  }
  const numeric = (input: number | undefined, fallback: number, min: number, max: number) =>
    typeof input === 'number' && Number.isFinite(input) ? numberIn(input, min, max) : fallback
  const flag = (value: boolean | undefined, fallback: boolean) => typeof value === 'boolean' ? value : fallback
  return {
    version: 1,
    name: name.trim() || '未命名版面',
    running,
    title,
    subtitle,
    body,
    paper: source.paper === 'A4' ? 'A4' : 'A5',
    marginMm: numeric(source.marginMm, 12, 8, 28),
    sizePt: numeric(source.sizePt, 11, 8, 24),
    leading: numeric(source.leading, 1.65, 1.1, 2.5),
    gridMm: numeric(source.gridMm, 5, 2, 15),
    autoSpacing: flag(source.autoSpacing, true),
    emphasizeLatin: flag(source.emphasizeLatin, true),
    includeRiver: flag(source.includeRiver, true),
    showGrid: flag(source.showGrid, false),
  }
}

export function emptyManuscript(): Manuscript {
  return { ...sample, name: '未命名版面', running: '', title: '', subtitle: '', body: '', includeRiver: false }
}
