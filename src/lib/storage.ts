import { visualSpecSchema, type VisualSpec } from './spec'

export type StoredSpec = { id: string; spec: VisualSpec; savedAt: string }

const SAVED_KEY = 'visualmind.saved.v1'
const RECENT_KEY = 'visualmind.recent.v1'
const THEME_KEY = 'visualmind.theme.v1'

function read(key: string): StoredSpec[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.flatMap((entry): StoredSpec[] => {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || typeof entry.savedAt !== 'string') return []
      const parsed = visualSpecSchema.safeParse(entry.spec)
      return parsed.success ? [{ id: entry.id, spec: parsed.data, savedAt: entry.savedAt }] : []
    })
  } catch { return [] }
}

function write(key: string, items: StoredSpec[]) {
  try { localStorage.setItem(key, JSON.stringify(items)) } catch {
    throw new Error('Browser storage is unavailable or full. Export your work before continuing.')
  }
}

export const getSaved = () => read(SAVED_KEY)
export const getRecent = () => read(RECENT_KEY)
export const storeTheme = (theme: string) => localStorage.setItem(THEME_KEY, theme)
export const getTheme = () => localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
export const saveSpec = (spec: VisualSpec) => {
  const item = { id: crypto.randomUUID(), spec: visualSpecSchema.parse(spec), savedAt: new Date().toISOString() }
  write(SAVED_KEY, [item, ...getSaved()])
  return item
}
export const addRecent = (spec: VisualSpec) => {
  const validated = visualSpecSchema.parse(spec)
  const items = [{ id: crypto.randomUUID(), spec: validated, savedAt: new Date().toISOString() }, ...getRecent().filter((item) => item.spec.title !== validated.title)].slice(0, 12)
  write(RECENT_KEY, items)
}
export const removeSaved = (id: string) => write(SAVED_KEY, getSaved().filter((item) => item.id !== id))
