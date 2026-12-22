const scope = 'https://www.googleapis.com/auth/drive.file'
const api = 'https://sheets.googleapis.com/v4/spreadsheets'
const sheet = 'Ledger backup'
const marker = 'TallyLedger encrypted backup v1'
let loadingIdentity

export function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  loadingIdentity ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2)
      else script.onerror()
    }
    script.onerror = () => {
      script.remove()
      loadingIdentity = undefined
      reject(new Error('Google sign-in could not load. Try connecting again.'))
    }
    document.head.append(script)
  })
  return loadingIdentity
}

export function authorizeGoogle(identity, clientId) {
  return new Promise((resolve, reject) => {
    const client = identity.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback(response) {
        if (response.error || !response.access_token || !identity.hasGrantedAllScopes(response, scope)) {
          reject(new Error('Allow access to this app’s Google Sheets files to continue.'))
          return
        }
        resolve({ token: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 })
      },
      error_callback() { reject(new Error('Google sign-in did not complete. Try again.')) },
    })
    client.requestAccessToken()
  })
}

async function request(path, token, body, method = 'GET') {
  const response = await fetch(api + path, {
    method,
    signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.error?.message || 'Google Sheets returned an error (' + response.status + ').')
  }
  return response.json()
}

export function backupSheetId(value) {
  const id = value.trim()
  if (/^[\w-]+$/.test(id)) return id
  try {
    const url = new URL(id)
    if (url.origin === 'https://docs.google.com') return /^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/.exec(url.pathname)?.[1]
  } catch {
    return undefined
  }
}

function valuesPath(id, range) {
  return '/' + id + '/values/' + encodeURIComponent("'" + sheet + "'!" + range)
}

export async function writeBackup(token, raw, date) {
  const chunks = raw.match(/.{1,40000}/g)
  const values = [[marker], [chunks.length], ...chunks.map((chunk) => [chunk])]
  const { spreadsheetId } = await request('?fields=spreadsheetId', token, {
    properties: { title: 'TallyLedger backup · ' + date },
    sheets: [{ properties: { title: sheet, gridProperties: { rowCount: values.length, columnCount: 1 } } }],
  }, 'POST')
  if (!/^[\w-]+$/.test(spreadsheetId ?? '')) throw new Error('Google Sheets did not return a backup ID.')
  const result = await request(valuesPath(spreadsheetId, 'A1:A' + values.length) + '?valueInputOption=RAW', token, { values }, 'PUT')
  if (result.updatedRows !== values.length) throw new Error('Google Sheets did not save the complete backup. Try again.')
  return 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/edit'
}

export async function readBackup(token, id) {
  const { values = [] } = await request(valuesPath(id, 'A:A') + '?valueRenderOption=UNFORMATTED_VALUE', token)
  const [header, count, ...chunks] = values
  if (header?.[0] !== marker || count?.[0] !== chunks.length || !chunks.length ||
      chunks.some((row) => typeof row?.[0] !== 'string' || row[0].length > 40000)) {
    throw new Error('This sheet does not contain a complete TallyLedger backup.')
  }
  return chunks.map(([chunk]) => chunk).join('')
}
