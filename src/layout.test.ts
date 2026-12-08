import { describe, expect, it } from 'vitest'
import { composePage, setLines, type Measure, type TextStyle } from './layout'
import { mm, parseManuscript, sample } from './model'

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

describe('single-page proof', () => {
  it('preserves exact physical page dimensions and flags content that cannot fit', () => {
    const layout = composePage(sample, measure)
    expect(layout.width).toBe(mm(148))
    expect(layout.height).toBe(mm(210))
    expect(layout.overflow).toBe(false)
    expect(composePage({ ...sample, body: '河边的早晨。'.repeat(200) }, measure).overflow).toBe(true)
    const larger = composePage({ ...sample, paper: 'A4' }, measure)
    expect(larger.height).toBe(mm(297))
  })

  it('round-trips source text without inserting spacing characters', () => {
    const project = parseManuscript(JSON.stringify(sample))
    expect(project.body).toBe(sample.body)
    expect(project.autoSpacing).toBe(true)
  })
})
