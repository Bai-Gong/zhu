import { describe, expect, it } from 'vitest'
import { composeDocument, setLines, type Measure, type TextStyle } from './layout'
import { mm, parseManuscript, pt, sample } from './model'

const measure: Measure = (text, size) => ({
  width: [...text].reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? size / 2 : size), 0),
  ascent: size, descent: size / 4,
})
const style: TextStyle = { size: 16, weight: 400, ink: 'ink' }

describe('Chinese and Latin composition', () => {
  it('keeps Chinese sentence and paired punctuation off forbidden wrap boundaries', () => {
    const lines = setLines('沿河旧码头「北门」与河湾，今天开放。走近（ 夜间）再看 ，回到台阶。', 65, style, measure, true, false)
    expect(lines.length).toBeGreaterThan(5)
    expect(lines.every(({ text }) => !/[（「]$|^[，。）」]/u.test(text))).toBe(true)
  })

  it('adds one eighth em between scripts without changing the original text', () => {
    const [mixed] = setLines('晨Studio45路。', 270, style, measure, true, true)
    const [noSpacing] = setLines('晨Studio45路。', 270, style, measure, false, true)
    expect(mixed.width - noSpacing.width).toBe(4)
    expect(mixed.text).toBe('晨Studio45路。')
    expect(mixed.pieces.find((piece) => piece.text === 'Studio45')?.style.ink).toBe('green')
    expect(mixed.pieces.find((piece) => piece.text === '晨')?.style.ink).toBe('ink')
  })

  it('does not start wrapped lines with interscript spacing', () => {
    const lines = setLines('晨Studio路。', 56, style, measure, true, true)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.every((line) => line.pieces[0]?.x === 0)).toBe(true)
  })

  it('does not duplicate whitespace that is explicitly authored at a script boundary', () => {
    const [withSpacing] = setLines('河 Studio', 240, style, measure, true, false)
    const [withoutSpacing] = setLines('河 Studio', 240, style, measure, false, false)
    expect(withSpacing.width).toBe(withoutSpacing.width)
  })
})

describe('paginated proof', () => {
  it('keeps the original single-page template and exact physical page geometry', () => {
    const layout = composeDocument(sample, measure)
    expect(layout.pages).toHaveLength(1)
    expect(layout.pages[0].width).toBe(mm(148))
    expect(layout.pages[0].height).toBe(mm(210))
    expect(layout.pages[0].illustration).not.toBeNull()
    expect(layout.overflow).toBe(false)
    const larger = composeDocument({ ...sample, paper: 'A4' }, measure)
    expect(larger.pages[0].height).toBe(mm(297))
  })

  it('continues one editable story across pages, preserving everything and the first-page art', () => {
    const body = '河边的早晨North Bank。「上岸后沿河走过去。」\n\n'.repeat(125) + '正文已经续排到这里。'
    const layout = composeDocument({ ...sample, body }, measure)
    expect(layout.overflow).toBe(false)
    expect(layout.pages.length).toBeGreaterThan(3)
    const assembled = layout.pages.flatMap((page) => page.runs
      .filter((run) => run.field === 'body').map((run) => run.text)).join('')
    expect(assembled.replace(/\s/g, '')).toBe(body.replace(/\s/g, ''))

    for (const [index, page] of layout.pages.entries()) {
      expect(page.bodyLines).toBeGreaterThan(0)
      expect(page.runs.filter((run) => run.field === 'folio').map((run) => run.text)).toEqual([String(index + 1).padStart(2, '0')])
      expect(page.runs.some((run) => run.field === 'title')).toBe(index === 0)
      expect(Boolean(page.illustration)).toBe(index === 0)
      expect(page.runs.some((run) => run.field === 'running')).toBe(true)
    }
  })

  it('keeps an isolated first line of a paragraph away from a page break', () => {
    const template = { ...sample, includeRiver: false }
    const full = composeDocument({ ...template, body: '甲'.repeat(3_000) }, measure)
    const first = full.pages[0]
    const capacity = first.bodyLines
    const glyphs = Math.floor((first.width - first.margin * 2) / pt(template.sizePt))
    const a = '甲'.repeat(glyphs * (capacity - 1))
    const b = '乙'.repeat(glyphs * 4)
    const proof = composeDocument({ ...template, body: `${a}\n${b}` }, measure)
    expect(proof.pages[0].bodyLines).toBe(capacity - 1)
    expect(proof.pages[0].runs.some((run) => run.text.includes('乙'))).toBe(false)
    expect(proof.pages[1].bodyLines).toBe(4)
  })

  it('ignores trailing blank lines when counting pages and reports genuinely unfit text', () => {
    expect(composeDocument({ ...sample, body: sample.body + '\n'.repeat(100) }, measure).pages).toHaveLength(1)
    const overwide = composeDocument({ ...sample, body: 'W'.repeat(150) }, measure)
    expect(overwide.overflow).toBe(true)
  })

  it('keeps version-one engineering files as unpaginated source text', () => {
    const legacy = { ...sample, body: sample.body.repeat(45) }
    const project = parseManuscript(JSON.stringify(legacy))
    expect(project.body).toBe(legacy.body)
    expect(project.version).toBe(1)
    expect(project.autoSpacing).toBe(true)
    expect(composeDocument(project, measure).pages.length).toBeGreaterThan(1)
    expect(JSON.stringify(project)).toBe(JSON.stringify(legacy))
  })
})
