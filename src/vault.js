import { budgetKey, dateKey, homeSectionLabels, loadExpenses, loadMonthlyCap, storageKey } from './ledger.js'

export const vaultKey = 'tallyledger.vault.v1'
export const pinPattern = '[0-9]{8,12}'
export const financeKinds = ['emis', 'loans', 'accounts', 'cash', 'cards']

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const bytes = (size) => crypto.getRandomValues(new Uint8Array(size))
export const hex = (input) => Array.from(input, (byte) => byte.toString(16).padStart(2, '0')).join('')
export const fromHex = (value) => Uint8Array.from(value.match(/../g), (pair) => Number.parseInt(pair, 16))

function toBase64(input) {
  let binary = ''
  for (let index = 0; index < input.length; index += 8192) {
    binary += String.fromCharCode(...input.subarray(index, index + 8192))
  }
  return btoa(binary)
}

async function deriveKey(pin, salt, extractable = false) {
  if (!new RegExp('^' + pinPattern + '$').test(pin)) throw new Error('Enter an 8 to 12 digit PIN.')
  const material = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromHex(salt), iterations: 600000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt'],
  )
}

export function initialData() {
  const previous = localStorage.getItem(storageKey) ?? localStorage.getItem('tallyledger_new_expenses')
  if (previous !== null) {
    try {
      if (!Array.isArray(JSON.parse(previous))) throw new Error()
    } catch {
      throw new Error('Existing expenses could not be read. They have been left in browser storage.')
    }
  }
  return {
    expenses: loadExpenses(dateKey()),
    cap: loadMonthlyCap(),
    profile: { name: '', email: '' },
    finance: Object.fromEntries(financeKinds.map((kind) => [kind, []])),
  }
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    dateKey(new Date(value + 'T12:00:00')) === value
}

function validEntries(list, validate) {
  return Array.isArray(list) && list.every((item) =>
    item && typeof item.id === 'string' && item.id && Number.isSafeInteger(item.amount) && validate(item)) &&
    new Set(list.map(({ id }) => id)).size === list.length
}

function validateData(data) {
  const { cap, profile, expenses, finance, homeSections } = data ?? {}
  return Number.isSafeInteger(cap) && cap > 0 &&
    typeof profile?.name === 'string' && typeof profile.email === 'string' &&
    (homeSections === undefined || (
      homeSections !== null && typeof homeSections === 'object' && !Array.isArray(homeSections) &&
      Object.entries(homeSections).every(([key, value]) => Object.hasOwn(homeSectionLabels, key) && typeof value === 'boolean')
    )) &&
    validEntries(expenses, (entry) => entry.amount >= 0 && validDate(entry.date) &&
      ['merchant', 'category', 'method', 'note', 'time'].every((field) => typeof entry[field] === 'string')) &&
    financeKinds.every((kind) => validEntries(finance?.[kind], (item) =>
      typeof item.name === 'string' && typeof item.note === 'string' &&
      (kind === 'accounts' || kind === 'cash'
        ? item.dueDate === '' && item.paid === false
        : item.amount > 0 && validDate(item.dueDate) && typeof item.paid === 'boolean')))
}

export async function seal(data, key, salt) {
  if (!validateData(data)) throw new Error('The ledger contains unreadable records.')
  const iv = bytes(12)
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(data)))
  return JSON.stringify({ version: 1, salt, iv: hex(iv), ciphertext: toBase64(new Uint8Array(cipher)) })
}

export async function createVault(pin, data) {
  const salt = hex(bytes(16))
  const key = await deriveKey(pin, salt)
  const raw = await seal(data, key, salt)
  return { key, salt, raw, data }
}

function readVault(raw) {
  const { version, salt, iv, ciphertext } = JSON.parse(raw) ?? {}
  if (version !== 1 || typeof salt !== 'string' || !/^[\da-f]{32}$/.test(salt) ||
      typeof iv !== 'string' || !/^[\da-f]{24}$/.test(iv) || typeof ciphertext !== 'string') {
    throw new Error('This backup or ledger format is unsupported.')
  }
  return { salt, iv, ciphertext }
}

async function decryptVault(key, raw, { salt, iv, ciphertext }) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromHex(iv) }, key, Uint8Array.from(atob(ciphertext), (char) => char.charCodeAt(0)),
  )
  const data = JSON.parse(decoder.decode(plaintext))
  if (!validateData(data)) throw new Error('The ledger data could not be read.')
  return { key, salt, raw, data }
}

export async function openVault(pin, raw) {
  const packet = readVault(raw)
  return decryptVault(await deriveKey(pin, packet.salt), raw, packet)
}

export function openVaultWithKey(key, raw) {
  return decryptVault(key, raw, readVault(raw))
}

export async function rotateVaultPin(raw, currentPin, newPin, canWrite) {
  if (currentPin === newPin) throw new Error('Choose a different recovery PIN.')
  const { data } = await openVault(currentPin, raw)
  const next = await createVault(newPin, data)
  await writeVault(next.raw, raw, canWrite)
  return next
}

export async function preparePasskeyKey(pin, raw) {
  const packet = readVault(raw)
  const key = await deriveKey(pin, packet.salt, true)
  await decryptVault(key, raw, packet)
  return { key, salt: packet.salt }
}

export async function writeVault(raw, expected, canWrite = () => true) {
  function write() {
    if (!canWrite() || localStorage.getItem(vaultKey) !== expected) return false
    localStorage.setItem(vaultKey, raw)
    return true
  }
  const saved = navigator.locks ? await navigator.locks.request(vaultKey, async () => write()) : write()
  if (!saved) throw new Error('The ledger changed or was locked.')
}

export function removeLegacyData() {
  for (const key of [storageKey, budgetKey, 'tallyledger_new_expenses']) localStorage.removeItem(key)
}
