import type { RecipientKeys } from '@/workers/proverClient'

const KEYS_KEY = 'charity.recipient.keys'
const NF_KEY = 'charity.recipient.nf'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

export function loadRecipientKeys(): RecipientKeys | null {
  return read<RecipientKeys | null>(KEYS_KEY, null)
}

export function saveRecipientKeys(keys: RecipientKeys) {
  write(KEYS_KEY, keys)
}

export function loadNullifiers(): Record<string, string> {
  return read<Record<string, string>>(NF_KEY, {})
}

export function saveNullifier(campaignId: string, nf: string) {
  write(NF_KEY, { ...loadNullifiers(), [campaignId]: nf })
}
