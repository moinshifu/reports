const scope = 'https://www.googleapis.com/auth/drive.file'
const api = 'https://sheets.googleapis.com/v4/spreadsheets'
const drive = 'https://www.googleapis.com/drive/v3/files'
const driveUpload = 'https://www.googleapis.com/upload/drive/v3/files'
const driveMarker = 'encrypted-ledger-v1'
const driveFields = 'id,name,createdTime'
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
          reject(new Error('Allow access to this app’s Google Drive files to continue.'))
          return
        }
        resolve({ token: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 })
      },
      error_callback() { reject(new Error('Google sign-in did not complete. Try again.')) },
    })
    client.requestAccessToken()
  })
}

async function googleRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + token, ...options.headers },
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.error?.message || 'Google returned an error (' + response.status + ').')
  }
  return response
}

async function sheetRequest(path, token, body, method = 'GET') {
  const response = await googleRequest(api + path, token, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
  })
  return response.json()
}

export async function writeDriveBackup(token, raw, name) {
  const boundary = 'tallyledger-' + crypto.randomUUID()
  const metadata = JSON.stringify({ name, mimeType: 'application/json', appProperties: { tallyledger: driveMarker } })
  const body = new Blob([
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata + '\r\n',
    '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n', raw, '\r\n--' + boundary + '--\r\n',
  ])
  const response = await googleRequest(driveUpload + '?uploadType=multipart&ignoreDefaultVisibility=true&fields=' + driveFields, token, {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
  })
  const file = await response.json()
  if (!/^[\w-]+$/.test(file.id ?? '')) throw new Error('Google Drive did not return a backup ID.')
  return file
}

export async function listDriveBackups(token, cursor) {
  const query = new URLSearchParams({
    q: "trashed = false and appProperties has { key='tallyledger' and value='" + driveMarker + "' }",
    fields: 'nextPageToken,files(' + driveFields + ')',
    orderBy: 'createdTime desc',
    pageSize: '50',
    spaces: 'drive',
  })
  if (cursor) query.set('pageToken', cursor)
  const response = await googleRequest(drive + '?' + query, token)
  return response.json()
}

export async function readDriveBackup(token, id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Select a Google Drive backup.')
  const response = await googleRequest(drive + '/' + id + '?alt=media', token)
  return response.text()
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
  const { spreadsheetId } = await sheetRequest('?fields=spreadsheetId', token, {
    properties: { title: 'TallyLedger backup · ' + date },
    sheets: [{ properties: { title: sheet, gridProperties: { rowCount: values.length, columnCount: 1 } } }],
  }, 'POST')
  if (!/^[\w-]+$/.test(spreadsheetId ?? '')) throw new Error('Google Sheets did not return a backup ID.')
  const result = await sheetRequest(valuesPath(spreadsheetId, 'A1:A' + values.length) + '?valueInputOption=RAW', token, { values }, 'PUT')
  if (result.updatedRows !== values.length) throw new Error('Google Sheets did not save the complete backup. Try again.')
  return 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/edit'
}

export async function readBackup(token, id) {
  const { values = [] } = await sheetRequest(valuesPath(id, 'A:A') + '?valueRenderOption=UNFORMATTED_VALUE', token)
  const [header, count, ...chunks] = values
  if (header?.[0] !== marker || count?.[0] !== chunks.length || !chunks.length ||
      chunks.some((row) => typeof row?.[0] !== 'string' || row[0].length > 40000)) {
    throw new Error('This sheet does not contain a complete TallyLedger backup.')
  }
  return chunks.map(([chunk]) => chunk).join('')
}
