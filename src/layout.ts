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
  number: number
  width: number
  height: number
  margin: number
  runs: TextRun[]
  rules: Rule[]
  illustration: Box | null
  overflow: boolean
  bodyLines: number
}

export interface DocumentLayout {
  pages: PageLayout[]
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
  paragraph: number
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
  const paragraphs = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n')
  for (const [paragraph, content] of paragraphs.entries()) {
    let line: PositionedLine = { pieces: [], width: 0, text: '', paragraph }
    let last = ''
    let spaces = ''
    const seal = () => {
      result.push(line)
      line = { pieces: [], width: 0, text: '', paragraph }
      last = ''
      spaces = ''
    }
    for (const atom of units(content)) {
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

function cutPage(lines: PositionedLine[], from: number, capacity: number): number {
  const to = Math.min(from + capacity, lines.length)
  if (capacity < 2 || to === lines.length || lines[to - 1].paragraph !== lines[to].paragraph) return to
  const paragraph = lines[to].paragraph
  let start = to - 1
  while (start > from && lines[start - 1].paragraph === paragraph) start -= 1
  const stayed = to - start
  const nextHasOne = to + 1 === lines.length || lines[to + 1].paragraph !== paragraph

  // Prefer moving the first or last isolated line when this page can still hold text.
  if (stayed === 1 && start > from) return start
  if (nextHasOne && stayed > 2) return to - 1
  if (nextHasOne && stayed === 2 && start > from) return start
  return to
}

export function composeDocument(source: Manuscript, measure: Measure): DocumentLayout {
  const [widthMm, heightMm] = pageFormats[source.paper]
  const width = mm(widthMm)
  const height = mm(heightMm)
  const margin = mm(source.marginMm)
  const frame = width - margin * 2
  const floor = height - margin - mm(9)
  const baseStyle: TextStyle = { size: pt(source.sizePt), weight: 400, ink: 'ink' }
  const captionStyle: TextStyle = { size: pt(8), weight: 400, ink: 'green' }
  const flow = (value: string, style: TextStyle, emphasis = false) =>
    value ? setLines(value, frame, style, measure, source.autoSpacing, emphasis) : []
  const fontBox = (style: TextStyle) => measure('筑', style.size, style.weight)
  const body = flow(source.body, baseStyle, source.emphasizeLatin)
  while (body.length > 0 && !body.at(-1)?.text) body.pop()
  const { ascent, descent } = fontBox(baseStyle)
  const lineHeight = baseStyle.size * source.leading
  const bodyFontHeight = ascent + descent
  const artHeight = Math.min(mm(63), frame * 0.49)
  const captionBox = fontBox(captionStyle)
  const reserveArt = mm(6) + artHeight + mm(4) + captionBox.ascent + captionBox.descent
  const pages: PageLayout[] = []
  let cursor = 0

  do {
    const number = pages.length + 1
    const first = number === 1
    const runs: TextRun[] = []
    const rules: Rule[] = []
    let overflow = false
    let y = margin
    let illustration: Box | null = null
    const rule = (position: number) => rules.push({ x1: margin, x2: width - margin, y: position })
    const write = (field: TextRun['field'], lines: PositionedLine[], style: TextStyle, leading: number) => {
      const { ascent: top, descent: bottom } = fontBox(style)
      for (const line of lines) {
        if (line.pieces.length && (y + top + bottom > floor + 0.1 || line.width > frame + 0.1)) overflow = true
        for (const piece of line.pieces) runs.push({
          ...piece.style, text: piece.text, x: margin + piece.x, baseline: y + top, width: piece.width, field,
        })
        y += style.size * leading
      }
    }

    const runningStyle: TextStyle = { size: pt(8), weight: 700, ink: 'green' }
    write('running', flow(source.running, runningStyle), runningStyle, 1.5)
    rule(y + mm(2))
    y += mm(9)
    if (first) {
      const titleStyle: TextStyle = { size: pt(source.sizePt * 2.35), weight: 700, ink: 'ink' }
      const subtitleStyle: TextStyle = { size: pt(9), weight: 700, ink: 'accent' }
      write('title', flow(source.title, titleStyle), titleStyle, 1.24)
      if (source.title) y += mm(1)
      write('subtitle', flow(source.subtitle.toLocaleUpperCase('en-US'), subtitleStyle), subtitleStyle, 1.35)
      rule(y + mm(3))
      y += mm(11)
    }

    const withArt = first && source.includeRiver
    const artSpace = withArt ? reserveArt : 0
    const bodyRoom = floor - y
    const capacity = withArt
      ? Math.floor((bodyRoom - artSpace + 0.001) / lineHeight)
      : Math.floor((bodyRoom - bodyFontHeight + 0.001) / lineHeight) + 1
    if (!first) {
      while (cursor < body.length && !body[cursor].text) cursor += 1
    }
    const blocked = !first && capacity <= 0 && cursor < body.length
    if (blocked) overflow = true

    const end = cutPage(body, cursor, Math.max(0, capacity))
    let visibleEnd = end
    while (visibleEnd > cursor && !body[visibleEnd - 1].text) visibleEnd -= 1
    const visible = body.slice(cursor, visibleEnd)
    const bodyLines = visible.filter((line) => line.text).length
    write('body', visible, baseStyle, source.leading)
    cursor = blocked ? body.length : end

    if (withArt) {
      y += mm(6)
      illustration = { x: margin, y, width: frame, height: artHeight }
      y += artHeight + mm(4)
      write('caption', flow('图 1　清晨的河湾与旧水闸', captionStyle), captionStyle, 1.4)
    }
    rule(height - margin - mm(4))
    const folio = String(number).padStart(2, '0')
    const folioWidth = measure(folio, captionStyle.size, captionStyle.weight).width
    runs.push({ ...captionStyle, text: folio, width: folioWidth, x: width - margin - folioWidth,
      baseline: height - margin + mm(1), field: 'folio' })
    pages.push({ number, width, height, margin, runs, rules, illustration, overflow, bodyLines })
  } while (cursor < body.length)

  return { pages, overflow: pages.some((page) => page.overflow), bodyLines: pages.reduce((count, page) => count + page.bodyLines, 0) }
}
