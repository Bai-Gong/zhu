import {
  AlertTriangle, Check, ChevronLeft, ChevronRight, Download, FileText, FolderOpen, Grid3X3, Image, MousePointer2,
  Plus, Minus, Save, Type, ZoomIn,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { paperInk, river } from './artwork'
import { desktop, openProjectOnDesktop, saveBytes } from './desktop'
import { createMeasure, loadTypesettingFonts } from './fonts'
import { composeDocument, type Measure, type PageLayout } from './layout'
import { emptyManuscript, manuscriptBodyLimit, mm, pageFormats, parseManuscript, sample, type Manuscript, type TextField } from './model'

const storageKey = 'baigong.zhu.document.v1'
const fieldLabels: Record<TextField, string> = { running: '页眉', title: '标题', subtitle: '英文副题', body: '正文' }

function initialDocument(): Manuscript {
  try {
    const value = localStorage.getItem(storageKey)
    return value ? parseManuscript(value) : { ...sample }
  } catch {
    return { ...sample }
  }
}

function RiverArtwork() {
  return (
    <div className="river-art" style={{ backgroundColor: river.background }} role="img" aria-label="清晨的河湾与旧水闸">
      <div className="river-sun" style={{ width: `${river.sun.size * 100}%`, left: `${river.sun.x * 100}%`,
        top: `${river.sun.y * 100}%`, backgroundColor: river.sun.color }} />
      {river.layers.map(({ color, points }) => (
        <div key={color} className="river-layer" style={{ backgroundColor: color,
          clipPath: `polygon(${points.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(',')})` }} />
      ))}
      {river.ripples.map(([x, y, length]) => <i className="river-ripple" key={x}
        style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${length * 100}%` }} />)}
    </div>
  )
}

function Paper({ layout, guide, spacing, measure, onEdit }: {
  layout: PageLayout
  guide: boolean
  spacing: number
  measure: Measure
  onEdit(field: TextField): void
}) {
  const { width, height, margin, illustration } = layout
  return (
    <article className="paper" lang="zh-CN" aria-label={`第 ${layout.number} 页出版校样`}
      data-page={layout.number} style={{ width, height }}>
      {guide && <div className="page-grid" aria-hidden="true" style={{ inset: margin, backgroundSize: `${mm(spacing)}px ${mm(spacing)}px` }} />}
      {layout.rules.map(({ x1, x2, y }, index) => (
        <i key={index} className="paper-rule" aria-hidden="true" style={{ left: x1, top: y, width: x2 - x1 }} />
      ))}
      {illustration && <div className="art-frame" style={{ left: illustration.x, top: illustration.y,
        width: illustration.width, height: illustration.height }}><RiverArtwork /></div>}
      {layout.runs.map((run, index) => {
        const { ascent, descent } = measure(run.text, run.size, run.weight)
        const editable = run.field !== 'folio' && run.field !== 'caption'
        return <span key={index} className={`paper-run${editable ? ' editable-run' : ''}`} data-field={run.field}
          onDoubleClick={() => { if (editable) onEdit(run.field as TextField) }}
          style={{ left: run.x, top: run.baseline - ascent, fontSize: run.size, fontWeight: run.weight,
            color: paperInk[run.ink], lineHeight: `${ascent + descent}px` }}>{run.text}</span>
      })}
    </article>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange(value: number): void
}
function NumberField({ label, value, min, max, step = 1, unit, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const read = (event: ChangeEvent<HTMLInputElement>) => {
    setDraft(event.currentTarget.value)
    const next = event.currentTarget.valueAsNumber
    if (Number.isFinite(next) && next >= min && next <= max) onChange(next)
  }
  return <label className="metric"><span>{label}</span>
    <span className="metric-value"><input type="number" min={min} max={max} step={step} value={draft}
      onChange={read} onBlur={() => setDraft(String(value))} />{unit && <span>{unit}</span>}</span>
  </label>
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
    {label}
  </label>
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="property-section"><h2>{title}</h2>{children}</section>
}

function IconButton({ label, children, active, onClick, disabled }: {
  label: string; children: ReactNode; active?: boolean; onClick(): void; disabled?: boolean;
}) {
  return <button type="button" className="icon-button" title={label} aria-label={label} aria-pressed={active}
    disabled={disabled} onClick={onClick}>{children}</button>
}

function PageStrip({ pages, current, title, running, onSelect }: {
  pages: readonly PageLayout[]
  current: number
  title: string
  running: string
  onSelect(index: number): void
}) {
  const activePage = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activePage.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current])

  return (
    <div className="page-strip">
      <div className="page-strip-title"><b>页面</b><small>{pages.length} 页</small></div>
      <nav className="page-strip-items" aria-label="页面缩略图">
        {pages.map((page, index) => {
          const active = current === index
          return <button type="button" key={page.number} className="page-card" aria-current={active ? 'page' : undefined}
            aria-label={`第 ${page.number} 页`} ref={active ? activePage : undefined} onClick={() => onSelect(index)}>
            <span aria-hidden="true" className="mini-paper">
              <strong>{(index === 0 ? title : running) || '筑'}</strong>
              {Array.from({ length: Math.min(page.illustration ? 4 : 10, page.bodyLines) }, (_, line) => <i key={line} />)}
              {page.illustration && <RiverArtwork />}
            </span>
            <span>{String(page.number).padStart(2, '0')}</span>
          </button>
        })}
      </nav>
    </div>
  )
}

function Rulers({ width, height, zoom, x, y }: { width: number; height: number; zoom: number; x: number; y: number }) {
  const marks = (dimension: number) => Array.from({ length: Math.floor(dimension / 2) + 1 }, (_, index) => index * 2)
  return <>
    <div className="ruler-h" aria-hidden="true">
      {marks(width).map((value) => <span key={value} className={value % 10 === 0 ? 'ruler-major' : ''}
        style={{ left: 17 + x + mm(value) * zoom }}>{value % 20 === 0 ? value : ''}</span>)}
    </div>
    <div className="ruler-v" aria-hidden="true">
      {marks(height).map((value) => <span key={value} className={value % 10 === 0 ? 'ruler-major' : ''}
        style={{ top: y + mm(value) * zoom }}>{value % 20 === 0 ? value : ''}</span>)}
    </div>
  </>
}

export function App() {
  const [manuscript, setManuscript] = useState(initialDocument)
  const [measure, setMeasure] = useState<Measure | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'layout' | 'preflight'>('layout')
  const [selectedField, setSelectedField] = useState<TextField>('body')
  const [selectedPage, setSelectedPage] = useState(0)
  const [zoomMode, setZoomMode] = useState<number | 'fit'>('fit')
  const [fitZoom, setFitZoom] = useState(0.77)
  const [viewport, setViewport] = useState({ width: 0, height: 0, left: 0, top: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const importer = useRef<HTMLInputElement>(null)
  const fields = useRef<Partial<Record<TextField, HTMLInputElement | HTMLTextAreaElement>>>({})
  const layout = useMemo(() => measure ? composeDocument(manuscript, measure) : null, [manuscript, measure])
  const pageCount = layout?.pages.length ?? 1
  const pageIndex = Math.min(selectedPage, pageCount - 1)
  const page = layout?.pages[pageIndex]
  const zoom = zoomMode === 'fit' ? fitZoom : zoomMode
  const [width, height] = pageFormats[manuscript.paper]

  useEffect(() => {
    setSelectedPage((previous) => Math.min(previous, pageCount - 1))
  }, [pageCount])

  useEffect(() => {
    stage.current?.scrollTo(0, 0)
  }, [pageIndex])

  useEffect(() => {
    let active = true
    void loadTypesettingFonts().then(() => {
      if (active) setMeasure(() => createMeasure())
    }).catch(() => { if (active) setError('随应用安装的排版字体未能加载。') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(manuscript))
    } catch {
      setError('本机自动保存未完成。可通过「保存工程」另存文件。')
    }
  }, [manuscript])

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const resize = new ResizeObserver(() => {
      const ratio = Math.min((element.clientWidth - 72) / mm(width), (element.clientHeight - 44) / mm(height))
      setFitZoom(Math.max(.2, Math.min(1.5, ratio)))
      setViewport({ width: element.clientWidth, height: element.clientHeight, left: element.scrollLeft, top: element.scrollTop })
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [height, width])

  function change<Key extends keyof Manuscript>(name: Key, value: Manuscript[Key]) {
    setManuscript((previous) => ({ ...previous, [name]: value }))
    setError('')
    setNotice('')
  }

  function editField(field: TextField) {
    setSelectedField(field)
    setMode('layout')
    requestAnimationFrame(() => fields.current[field]?.focus())
  }

  function openText(text: string) {
    setManuscript(parseManuscript(text))
    setSelectedPage(0)
    setMode('layout')
    setError('')
    setNotice('工程已打开')
  }

  async function openProject() {
    if (!desktop) {
      importer.current?.click()
      return
    }
    try {
      const content = await openProjectOnDesktop()
      if (content) openText(content)
    } catch (problem) {
      setNotice('')
      setError(problem instanceof Error ? problem.message : String(problem))
    }
  }

  async function saveProject() {
    try {
      if (await saveBytes(manuscript.name, 'zhu', new TextEncoder().encode(JSON.stringify(manuscript, null, 2)))) {
        setError('')
        setNotice('工程已保存')
      }
    } catch (problem) {
      setNotice('')
      setError(problem instanceof Error ? problem.message : String(problem))
    }
  }

  async function publish() {
    if (!layout || layout.overflow || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { makePdf } = await import('./pdf')
      const document = await makePdf(layout, manuscript.name)
      if (await saveBytes(manuscript.name, 'pdf', document)) {
        setNotice(`PDF 已导出，共 ${layout.pages.length} 页，中文字可选中复制`)
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusy(false)
    }
  }

  function resetDocument(next: Manuscript) {
    setManuscript(next)
    setSelectedPage(0)
    setZoomMode('fit')
    setMode('layout')
    setError('')
    setNotice('')
  }

  const scaleBy = (factor: number) => setZoomMode(Math.max(.25, Math.min(2, zoom * factor)))
  const showGuides = mode === 'layout' && manuscript.showGrid
  const fileTab = `${manuscript.name.trim() || '未命名版面'}.zhu`
  const rulerX = 27 + Math.max(0, (viewport.width - 54 - mm(width) * zoom) / 2) - viewport.left
  const rulerY = 19 + Math.max(0, (viewport.height - 38 - mm(height) * zoom) / 2) - viewport.top
  return (
    <main className="app-shell">
      <header className="menu-bar">
        <div className="wordmark"><span className="app-icon" aria-hidden="true">筑</span><b>百工·筑</b></div>
        <div className="menu-actions">
          <IconButton label="打开工程" onClick={() => void openProject()}><FolderOpen size={16} /></IconButton>
          <IconButton label="保存工程" onClick={() => void saveProject()}><Save size={16} /></IconButton>
          <button type="button" onClick={() => resetDocument(emptyManuscript())}>新建</button>
          <button type="button" onClick={() => resetDocument({ ...sample })}>打开样稿</button>
        </div>
        <input hidden ref={importer} accept=".zhu,application/json" type="file" onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          if (file.size > 10 * 1024 * 1024) { setError('文件超过 10 MB。'); return }
          void file.text().then(openText).catch((problem: unknown) => {
            setError(problem instanceof Error ? problem.message : String(problem))
          })
        }} />
      </header>
      <nav className="workspace-tabs" aria-label="工作区">
        <button type="button" aria-pressed={mode === 'layout'} onClick={() => setMode('layout')}>排版</button>
        <button type="button" aria-pressed={mode === 'preflight'} onClick={() => setMode('preflight')}>印前检查</button>
        <button type="button" className="publish-button" disabled={busy || !layout || layout.overflow} onClick={() => void publish()}>
          <Download size={15} />{busy ? '正在导出…' : '导出 PDF'}
        </button>
      </nav>
      <div className="document-bar"><div><FileText size={15} /><span title={fileTab}>{fileTab}</span></div></div>
      <div className="workspace">
        <nav className="tool-rail" aria-label="版面工具">
          <IconButton label="选择校样" active={mode === 'preflight'} onClick={() => setMode('preflight')}><MousePointer2 size={19} /></IconButton>
          <IconButton label="编辑正文" active={mode === 'layout'} onClick={() => editField('body')}><Type size={18} /></IconButton>
          <IconButton label="显示河湾插画" active={manuscript.includeRiver} onClick={() => change('includeRiver', !manuscript.includeRiver)}><Image size={18} /></IconButton>
          <IconButton label="显示版面网格" active={showGuides} onClick={() => {
            setMode('layout')
            change('showGrid', !showGuides)
          }}><Grid3X3 size={17} /></IconButton>
          <IconButton label="适合窗口" onClick={() => setZoomMode('fit')}><ZoomIn size={17} /></IconButton>
        </nav>
        <section className="editor" aria-label="页面与标尺">
          <div className="canvas-toolbar">
            <span><FileText size={14} /><b>{manuscript.paper}</b></span>
            <span className="dimensions">{width} × {height} mm</span>
            <div className="page-navigation" aria-label="校样翻页">
              <IconButton label="上一页" disabled={pageIndex === 0} onClick={() => setSelectedPage(pageIndex - 1)}><ChevronLeft size={15} /></IconButton>
              <input aria-label="当前页码" inputMode="numeric" key={pageIndex} defaultValue={pageIndex + 1}
                onFocus={event => event.currentTarget.select()}
                onKeyDown={event => {
                  if (event.key === 'Escape') event.currentTarget.value = String(pageIndex + 1)
                  if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
                }}
                onBlur={event => {
                  const value = event.currentTarget.value.trim()
                  if (/^\d+$/.test(value)) setSelectedPage(Math.max(0, Math.min(pageCount - 1, Number(value) - 1)))
                  event.currentTarget.value = String(pageIndex + 1)
                }} />
              <output aria-label="总页数">/ {pageCount}</output>
              <IconButton label="下一页" disabled={pageIndex + 1 >= pageCount} onClick={() => setSelectedPage(pageIndex + 1)}><ChevronRight size={15} /></IconButton>
            </div>
            <span className="toolbar-spacer" />
            <IconButton label="缩小" onClick={() => scaleBy(0.9)}><Minus size={14} /></IconButton>
            <button className="zoom-value" onClick={() => setZoomMode('fit')} title="适合窗口">{Math.round(zoom * 100)}%</button>
            <IconButton label="放大" onClick={() => scaleBy(1.12)}><Plus size={14} /></IconButton>
          </div>
          <Rulers width={width} height={height} zoom={zoom} x={rulerX} y={rulerY} />
          <div className="canvas-stage" tabIndex={0} ref={stage} onScroll={(event) => {
            const element = event.currentTarget
            setViewport({ width: element.clientWidth, height: element.clientHeight, left: element.scrollLeft, top: element.scrollTop })
          }}>
            {page && measure ? <div className="page-size" style={{ width: page.width * zoom, height: page.height * zoom }}>
              <div className="paper-transform" style={{ transform: `scale(${zoom})` }}>
                <Paper layout={page} guide={showGuides} spacing={manuscript.gridMm} measure={measure} onEdit={editField} />
              </div>
            </div> : <p className="loading">正在加载排版字体…</p>}
          </div>
          <PageStrip pages={layout?.pages ?? []} current={pageIndex} title={manuscript.title}
            running={manuscript.running} onSelect={setSelectedPage} />
        </section>
        <aside className="inspector" aria-label="版面属性">
          <div className="inspector-tabs">
            <button type="button" aria-pressed={mode === 'layout'} onClick={() => setMode('layout')}>属性</button>
            <button type="button" aria-pressed={mode === 'preflight'} onClick={() => setMode('preflight')}>印前检查</button>
          </div>
          {mode === 'layout' ? <div className="properties">
            <Panel title="版面">
              <label className="metric"><span>纸张</span><select value={manuscript.paper}
                onChange={(event) => change('paper', event.currentTarget.value === 'A4' ? 'A4' : 'A5')}>
                <option value="A5">A5　148 × 210 mm</option><option value="A4">A4　210 × 297 mm</option></select></label>
              <div className="metric-columns">
                <NumberField label="页边距" min={8} max={28} value={manuscript.marginMm} unit="mm" onChange={(value) => change('marginMm', value)} />
                <NumberField label="网格间距" min={2} max={15} value={manuscript.gridMm} unit="mm" onChange={(value) => change('gridMm', value)} />
              </div>
              <div className="check-row">
                <Toggle label="显示排版网格" checked={manuscript.showGrid} onChange={(value) => change('showGrid', value)} />
                <Toggle label="插入河湾插画" checked={manuscript.includeRiver} onChange={(value) => change('includeRiver', value)} />
              </div>
            </Panel>
            <Panel title="文字">
              <div className="metric typeface"><span>字体</span><strong>思源宋体 <small>常规 / 粗体</small></strong></div>
              <div className="metric-columns">
                <NumberField label="正文字号" min={8} max={24} step={0.5} value={manuscript.sizePt} unit="pt" onChange={(value) => change('sizePt', value)} />
                <NumberField label="行距倍率" min={1.1} max={2.5} step={0.05} value={manuscript.leading} unit="×" onChange={(value) => change('leading', value)} />
              </div>
              <div className="check-row">
                <Toggle label="中英文自动留隙" checked={manuscript.autoSpacing} onChange={(value) => change('autoSpacing', value)} />
                <Toggle label="强调英文与数字" checked={manuscript.emphasizeLatin} onChange={(value) => change('emphasizeLatin', value)} />
              </div>
            </Panel>
            <Panel title="内容">
              <label className="text-field"><span>工程名称</span>
                <input value={manuscript.name} maxLength={64} onChange={(event) => change('name', event.currentTarget.value)} /></label>
              <div className="fields-tab" aria-label="文字区域">
                {(Object.keys(fieldLabels) as TextField[]).map((field) => <button key={field} type="button"
                  aria-pressed={field === selectedField} onClick={() => editField(field)}>{fieldLabels[field]}</button>)}
              </div>
              {selectedField === 'body' ? <label className="text-field"><span>正文</span><textarea ref={(node) => { fields.current.body = node ?? undefined }}
                value={manuscript.body} maxLength={manuscriptBodyLimit} rows={8} onChange={(event) => change('body', event.currentTarget.value)} /></label>
                : <label className="text-field"><span>{fieldLabels[selectedField]}</span><input ref={(node) => { fields.current[selectedField] = node ?? undefined }}
                  value={manuscript[selectedField]} maxLength={200} onChange={(event) => change(selectedField, event.currentTarget.value)} /></label>}
            </Panel>
          </div> : <div className="properties">
            <Panel title="页面检查">
              <p className={layout?.overflow ? 'check-failed' : 'check-passed'}>{layout?.overflow ? <AlertTriangle size={16} /> : <Check size={16} />}
                {layout?.overflow ? '内容已超出页面' : '内容位于页边距内'}</p>
              <dl className="audit"><dt>纸张尺寸</dt><dd>{width} × {height} mm</dd><dt>当前页正文</dt><dd>{page?.bodyLines ?? 0} 行</dd>
                <dt>全文正文</dt><dd>{layout?.bodyLines ?? 0} 行</dd><dt>页面数量</dt><dd>{pageCount} 页</dd>
                <dt>标点避头尾</dt><dd>已启用</dd><dt>中英文留隙</dt><dd>{manuscript.autoSpacing ? '已启用' : '关闭'}</dd></dl>
              {layout?.overflow && <button type="button" onClick={() => editField('body')}>返回编辑正文</button>}
            </Panel>
            <Panel title="导出设置">
              <dl className="audit"><dt>输出格式</dt><dd>PDF</dd><dt>字体</dt><dd>嵌入已用字形</dd><dt>文字层</dt><dd>可选中与检索</dd></dl>
              <button type="button" className="publish-button" disabled={busy || !layout || layout.overflow}
                onClick={() => void publish()}><Download size={15} />{busy ? '正在导出…' : '导出 PDF'}</button>
            </Panel>
          </div>}
        </aside>
      </div>
      <footer className="status-bar">
        <span>第 {pageIndex + 1} / {pageCount} 页 · {manuscript.paper}</span>
        <span className={error || layout?.overflow ? 'warning' : ''} role="status">
          {error || notice || (layout?.overflow ? '内容溢出，导出前请调整页面' : '本机自动保存')}
        </span>
      </footer>
    </main>
  )
}
