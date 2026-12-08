import { invoke, isTauri } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'

export const desktop = isTauri()

export async function saveBytes(name: string, ext: 'pdf' | 'zhu', payload: Uint8Array): Promise<boolean> {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, '_') || '未命名版面'
  const defaultPath = `${cleaned}.${ext}`
  if (desktop) {
    const picked = await save({ title: ext === 'pdf' ? '导出 PDF' : '保存筑工程', defaultPath,
      filters: [{ name: ext === 'pdf' ? 'PDF 文档' : '百工·筑工程', extensions: [ext] }] })
    if (!picked) return false
    const path = picked.toLowerCase().endsWith(`.${ext}`) ? picked : `${picked}.${ext}`
    await invoke('write_file', { path, bytes: Array.from(payload) })
    return true
  }

  const url = URL.createObjectURL(new Blob([new Uint8Array(payload)], { type: ext === 'pdf' ? 'application/pdf' : 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = defaultPath
  anchor.hidden = true
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

export async function openProjectOnDesktop(): Promise<string | null> {
  const path = await open({ title: '打开筑工程', filters: [{ name: '百工·筑工程', extensions: ['zhu'] }] })
  return typeof path === 'string' ? invoke('read_project', { path }) : null
}
