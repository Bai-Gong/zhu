import { mm, pageFormats, pt, type Manuscript, type TextField } from './model'

export type Weight = 400 | 700
export type Ink = 'ink' | 'green' | 'accent'

export interface TextStyle {
  size: number
  weight: Weight
  ink: Ink
}

export interface TextRun extends TextStyle {
  text: string
  x: number
  baseline: number
  width: number
  field: TextField | 'folio' | 'caption'
}

export interface Rule {
  x1: number
  x2: number
  y: number
}
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface PageLayout {
  width: number
  height: number
  margin: number
  runs: TextRun[]
  rules: Rule[]
  illustration: Box | null
  overflow: boolean
  bodyLines: number
}

export interface Measurement {
  width: number
  ascent: number
  descent: number
}
export type Measure = (text: string, size: number, weight: Weight) => Measurement

const opening = '“‘（《「『【〔〈〖〘〚([{'
const closing = '”’），。！？；：、》」』】〕〉〗〙〛％…—)]},.!?:;%'
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
const scriptOf = (char: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}]/u.test(char)
  ? 'cjk' : /[\p{Script=Latin}\p{Decimal_Number}]/u.test(char) ? 'latin' : 'other'
const isSpace = (ch: string) => /^[ \t]+$/u.test(ch)

interface Atom {
  segments: string[]
  first: string
  last: string
}

function units(paragraph: string): Atom[] {
  const result: Atom[] = []
  for (const { segment } of segmenter.segment(paragraph.replaceAll('\t', ' '))) {
    const previous = result.at(-1)
    if (previous && isSpace(previous.last) && !isSpace(segment)) {
      let prior = result.length - 2
      while (prior >= 0 && isSpace(result[prior].last)) prior -= 1
      if (prior >= 0 && (opening.includes(result[prior].last) || closing.includes(segment))) {
        const atom = result[prior]
        atom.segments.push(...result.splice(prior + 1).flatMap((space) => space.segments), segment)
        atom.last = segment
        continue
      }
    }
    const joins = previous && !isSpace(segment) && !isSpace(previous.last)
      && (opening.includes(previous.last) || closing.includes(segment)
        || (scriptOf(previous.last) === 'latin' && scriptOf(segment) === 'latin')
        || ((previous.last === '-' || previous.last === '’' || previous.last === '/') && scriptOf(segment) === 'latin'))
    if (joins) {
      previous.segments.push(segment)
      previous.last = segment
    } else {
      result.push({ segments: [segment], first: segment, last: segment })
    }
  }
  return result
}

interface Piece {
  text: string
  style: TextStyle
  x: number
  width: number
}

interface PositionedLine {
  pieces: Piece[]
  width: number
  text: string
}

function needsGap(left: string, right: string): boolean {
  const a = scriptOf(left)
  const b = scriptOf(right)
  return (a === 'cjk' && b === 'latin') || (a === 'latin' && b === 'cjk')
}

function atomPieces(atom: Atom, style: TextStyle, measure: Measure, emphasis: boolean, spacing: boolean): Piece[] {
  const pieces: Array<{ text: string; style: TextStyle; before: number }> = []
  let last = ''
  for (const segment of atom.segments) {
    const ink: Ink = emphasis && scriptOf(segment) === 'latin' ? 'green' : style.ink
    const gap = spacing && needsGap(last, segment) ? style.size / 8 : 0
    const previous = pieces.at(-1)
    if (previous && previous.style.ink === ink && !gap) previous.text += segment
    else pieces.push({ text: segment, style: { ...style, ink }, before: gap })
    last = segment
  }

  let x = 0
  return pieces.map((piece) => {
    const pieceWidth = measure(piece.text, style.size, style.weight).width
    x += piece.before
    const result = { text: piece.text, style: piece.style, x, width: pieceWidth }
    x += pieceWidth
    return result
  })
}

export function setLines(
  text: string, width: number, style: TextStyle, measure: Measure, spacing: boolean, emphasis: boolean,
): PositionedLine[] {
  const result: PositionedLine[] = []
  const spaceWidth = measure(' ', style.size, style.weight).width
  for (const paragraph of text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n')) {
    let line = { pieces: [] as Piece[], width: 0, text: '' }
    let last = ''
    let spaces = ''
    const seal = () => {
      result.push(line)
      line = { pieces: [], width: 0, text: '' }
      last = ''
      spaces = ''
    }
    for (const atom of units(paragraph)) {
      const atomText = atom.segments.join('')
      if (isSpace(atomText)) {
        if (line.text) spaces += atomText
        continue
      }
      const measured = atomPieces(atom, style, measure, emphasis, spacing)
      const tail = measured.at(-1)
      const atomWidth = tail ? tail.x + tail.width : 0
      const gap = () => line.width > 0
        ? (spaces ? spaces.length * spaceWidth : spacing && needsGap(last, atom.first) ? style.size / 8 : 0)
        : 0
      if (line.width && line.width + gap() + atomWidth > width) seal()
      const offset = line.width + gap()
      if (spaces) line.pieces.push({ text: spaces, x: line.width, style, width: spaces.length * spaceWidth })
      line.pieces.push(...measured.map((piece) => ({ ...piece, x: piece.x + offset })))
      line.width = offset + atomWidth
      line.text += spaces + atomText
      spaces = ''
      last = atom.last
    }
    seal()
  }
  return result
}

export function composePage(source: Manuscript, measure: Measure): PageLayout {
  const [widthMm, heightMm] = pageFormats[source.paper]
  const width = mm(widthMm)
  const height = mm(heightMm)
  const margin = mm(source.marginMm)
  const frame = width - margin * 2
  const runs: TextRun[] = []
  const rules: Rule[] = []
  let y = margin
  let overflow = false
  const floor = height - margin - mm(9)
  const rule = (position: number) => rules.push({ x1: margin, x2: width - margin, y: position })

  function write(
    field: TextRun['field'], value: string, style: TextStyle, leading: number, emphasizeLatin = false,
  ): number {
    if (!value) return 0
    const lines = setLines(value, frame, style, measure, source.autoSpacing, emphasizeLatin)
    const { ascent, descent } = measure(value[0] || '筑', style.size, style.weight)
    for (const line of lines) {
      if (y + ascent + descent > floor || line.width > frame + 0.1) overflow = true
      for (const piece of line.pieces) runs.push({
        ...piece.style, text: piece.text, x: margin + piece.x, baseline: y + ascent, width: piece.width, field,
      })
      y += style.size * leading
    }
    return lines.length
  }

  write('running', source.running, { size: pt(8), weight: 700, ink: 'green' }, 1.5)
  rule(y + mm(2))
  y += mm(9)
  write('title', source.title, { size: pt(source.sizePt * 2.35), weight: 700, ink: 'ink' }, 1.24)
  if (source.title) y += mm(1)
  write('subtitle', source.subtitle.toLocaleUpperCase('en-US'), { size: pt(9), weight: 700, ink: 'accent' }, 1.35)
  rule(y + mm(3))
  y += mm(11)
  const bodyLines = write('body', source.body, { size: pt(source.sizePt), weight: 400, ink: 'ink' }, source.leading, source.emphasizeLatin)

  let illustration: Box | null = null
  if (source.includeRiver) {
    y += mm(6)
    illustration = { x: margin, y, width: frame, height: Math.min(mm(63), frame * 0.49) }
    y += illustration.height + mm(4)
    write('caption', '图 1　清晨的河湾与旧水闸', { size: pt(8), weight: 400, ink: 'green' }, 1.4)
  }
  rule(height - margin - mm(4))
  const folioStyle: TextStyle = { size: pt(8), weight: 400, ink: 'green' }
  const folio = '01'
  const folioWidth = measure(folio, folioStyle.size, folioStyle.weight).width
  runs.push({ ...folioStyle, text: folio, width: folioWidth, x: width - margin - folioWidth, baseline: height - margin + mm(1), field: 'folio' })
  return { width, height, margin, runs, rules, illustration, overflow, bodyLines }
}
