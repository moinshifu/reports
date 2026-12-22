import { fromHex, hex, vaultKey } from './vault.js'

export const passkeyStorageKey = 'tallyledger.passkey.v1'
const random = (count) => crypto.getRandomValues(new Uint8Array(count))
const validHex = (value, length) => typeof value === 'string' && value.length === length && /^[\da-f]+$/.test(value)

export function readPasskey() {
  try {
    const record = JSON.parse(localStorage.getItem(passkeyStorageKey))
    if (record && typeof record.id === 'string' && /^(?:[\da-f]{2}){1,1023}$/.test(record.id) &&
        validHex(record.input, 64) && validHex(record.iv, 24) && validHex(record.salt, 32) &&
        validHex(record.wrapped, 96) && record.salt === JSON.parse(localStorage.getItem(vaultKey))?.salt) return record
  } catch {
    // The recovery PIN can still open the ledger.
  }
  return null
}

export function platformPasskeyAvailable() {
  return window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.() ?? Promise.resolve(false)
}

export async function createDeviceCredential() {
  const input = random(32)
  const credential = await navigator.credentials.create({ publicKey: {
    challenge: random(32),
    rp: { name: 'TallyLedger', id: window.location.hostname },
    user: { id: random(32), name: 'TallyLedger', displayName: 'TallyLedger device unlock' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
    attestation: 'none',
    timeout: 60000,
    extensions: { prf: { eval: { first: input } } },
  } })
  const prf = credential?.getClientExtensionResults().prf
  if (!credential || (!prf?.enabled && !prf?.results?.first)) {
    throw new Error('This passkey does not support encrypted ledger unlock. Use a compatible device or browser.')
  }
  return { id: hex(new Uint8Array(credential.rawId)), input: hex(input), secret: prf.results?.first }
}

async function deviceSecret({ id, input }) {
  const credential = await navigator.credentials.get({ publicKey: {
    challenge: random(32),
    rpId: window.location.hostname,
    allowCredentials: [{ type: 'public-key', id: fromHex(id), transports: ['internal'] }],
    userVerification: 'required',
    timeout: 60000,
    extensions: { prf: { eval: { first: fromHex(input) } } },
  } })
  const secret = credential?.getClientExtensionResults().prf?.results?.first
  if (!secret || hex(new Uint8Array(credential.rawId)) !== id) {
    throw new Error('This passkey could not unlock the ledger. Use your recovery PIN.')
  }
  return secret
}

function wrapParameters(iv, salt) {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('TallyLedger passkey v1:' + salt) }
}

export async function bindDeviceCredential({ id, input, secret }, { key, salt }) {
  const material = secret ?? await deviceSecret({ id, input })
  const wrappingKey = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['wrapKey'])
  const iv = random(12)
  const wrapped = await crypto.subtle.wrapKey('raw', key, wrappingKey, wrapParameters(iv, salt))
  return { id, input, salt, iv: hex(iv), wrapped: hex(new Uint8Array(wrapped)) }
}

export async function openDeviceKey(record) {
  const material = await deviceSecret(record)
  const wrappingKey = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['unwrapKey'])
  return crypto.subtle.unwrapKey(
    'raw', fromHex(record.wrapped), wrappingKey, wrapParameters(fromHex(record.iv), record.salt),
    { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'],
  )
}
