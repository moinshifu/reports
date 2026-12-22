import { useEffect, useState } from 'react'
import { CloudDownload, CloudUpload, Download, Upload } from 'lucide-react'
import { downloadFile } from '../download.js'
import {
  authorizeGoogle, backupSheetId, listDriveBackups, loadGoogleIdentity,
  readBackup, readDriveBackup, writeBackup, writeDriveBackup,
} from '../googleBackup.js'
import { dateKey } from '../ledger.js'
import { openVault, pinPattern } from '../vault.js'

const configKey = 'tallyledger.google-client-id'
const clientIdPattern = '[A-Za-z0-9_\\-]+[.]apps[.]googleusercontent[.]com'
const setupGuide = 'https://developers.google.com/workspace/drive/api/quickstart/js'

function backupName() {
  return 'tallyledger-backup-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + 'Z.json'
}

function BackupPin() {
  return (
    <label>PIN used when creating the backup<input name="pin" type="password" inputMode="numeric"
      autoComplete="off" pattern={pinPattern} maxLength={12} required /></label>
  )
}

export default function BackupSettings({ getBackup, onRestore }) {
  const [clientId, setClientId] = useState(() => localStorage.getItem(configKey) || import.meta.env.VITE_GOOGLE_CLIENT_ID || '')
  const [identity, setIdentity] = useState(null)
  const [grant, setGrant] = useState(null)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [sheetLink, setSheetLink] = useState('')
  const [driveLink, setDriveLink] = useState('')
  const [driveFiles, setDriveFiles] = useState(null)
  const [cursor, setCursor] = useState('')
  const [preview, setPreview] = useState(null)

  useEffect(() => {
    if (!clientId) return
    let active = true
    loadGoogleIdentity().then((api) => { if (active) setIdentity(api) })
      .catch((failure) => {
        if (active) setFeedback({ area: 'google', error: true, message: failure.message })
      })
    return () => { active = false }
  }, [clientId])

  async function run(area, action) {
    if (busy) return
    setFeedback(null)
    setBusy(area)
    try {
      const message = await action()
      if (message) setFeedback({ area, message })
    } catch (failure) {
      const message = failure.name === 'OperationError'
        ? 'That PIN did not unlock the backup.'
        : failure.name === 'SyntaxError' ? 'This backup file could not be read.'
          : failure.message || 'The operation could not be completed.'
      setFeedback({ area, error: true, message })
    } finally {
      setBusy('')
    }
  }

  function saveClient(event) {
    event.preventDefault()
    const value = new FormData(event.currentTarget).get('clientId').trim()
    return run('google', () => {
      if (!new RegExp('^' + clientIdPattern + '$').test(value)) {
        throw new Error('Enter a Google OAuth Web client ID ending in .apps.googleusercontent.com.')
      }
      localStorage.setItem(configKey, value)
      setGrant(null)
      setDriveFiles(null)
      setCursor('')
      setPreview(null)
      setDriveLink('')
      setSheetLink('')
      setClientId(value)
      return 'Google client ID saved.'
    })
  }

  function connect() {
    return run('google', async () => {
      if (!identity) {
        setIdentity(await loadGoogleIdentity())
        return 'Google sign-in is ready. Select Connect Google again.'
      }
      const nextGrant = await authorizeGoogle(identity, clientId)
      setGrant(nextGrant)
      setDriveFiles(null)
      setCursor('')
      setDriveLink('')
      setSheetLink('')
      setPreview(null)
      return 'Google connected.'
    })
  }

  function accessToken() {
    if (!grant || grant.expires <= Date.now()) {
      setGrant(null)
      throw new Error('Connect Google again to continue.')
    }
    return grant.token
  }

  function saveLocal() {
    return run('local', () => {
      downloadFile(getBackup(), backupName(), 'application/json')
      return 'Backup download started.'
    })
  }

  function saveDrive() {
    return run('drive', async () => {
      setDriveLink('')
      const file = await writeDriveBackup(accessToken(), getBackup(), backupName())
      setDriveLink('https://drive.google.com/file/d/' + file.id + '/view')
      setDriveFiles(null)
      setCursor('')
      return 'Backup saved to Google Drive.'
    })
  }

  function loadDriveFiles(pageToken) {
    return run('drive', async () => {
      const page = await listDriveBackups(accessToken(), pageToken)
      setDriveFiles((previous) => pageToken ? [...(previous ?? []), ...(page.files ?? [])] : (page.files ?? []))
      setCursor(page.nextPageToken ?? '')
    })
  }

  function saveSheet() {
    return run('sheets', async () => {
      setSheetLink('')
      setSheetLink(await writeBackup(accessToken(), getBackup(), dateKey()))
      return 'Backup saved to Google Sheets.'
    })
  }

  function inspectBackup(event, area, read) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    return run(area, async () => {
      setPreview(null)
      const { raw, name } = await read(fields)
      const { data } = await openVault(fields.pin, raw)
      form.elements.pin.value = ''
      setPreview({ area, data, name })
    })
  }

  function inspectLocal(event) {
    return inspectBackup(event, 'local', async ({ file }) => {
      if (!file?.size) throw new Error('Choose a TallyLedger backup file.')
      return { raw: await file.text(), name: file.name }
    })
  }

  function inspectDrive(event) {
    return inspectBackup(event, 'drive', async ({ fileId }) => {
      const file = driveFiles?.find(({ id }) => id === fileId)
      if (!file) throw new Error('Select a Google Drive backup.')
      return { raw: await readDriveBackup(accessToken(), file.id), name: file.name }
    })
  }

  function inspectSheet(event) {
    return inspectBackup(event, 'sheets', async ({ sheet }) => {
      const id = backupSheetId(sheet)
      if (!id) throw new Error('Enter a Google Sheets link or spreadsheet ID.')
      return { raw: await readBackup(accessToken(), id), name: 'Google Sheets backup' }
    })
  }

  function restore() {
    return run(preview.area, async () => {
      if (!await onRestore(preview.data)) throw new Error('The backup could not be restored.')
      setPreview(null)
      return 'Backup restored.'
    })
  }

  function clearPreview(area) {
    if (preview?.area === area) setPreview(null)
  }

  function confirmation(area) {
    if (preview?.area !== area) return null
    return (
      <div className="restore-preview">
        <strong>{preview.name}</strong>
        <p>{preview.data.expenses.length} expense records. Restoring replaces this device’s expenses, budget, profile, finance entries, and Home preferences.</p>
        <div className="workspace-actions">
          <button className="danger-button" type="button" onClick={restore} disabled={Boolean(busy)}>Replace with backup</button>
          <button className="secondary-button" type="button" onClick={() => setPreview(null)} disabled={Boolean(busy)}>Cancel</button>
        </div>
      </div>
    )
  }

  function status(area) {
    return (
      <div role="status" className="backup-status">
        {busy === area && <p className="workspace-hint">Working…</p>}
        {feedback?.area === area && <p className={feedback.error ? 'form-error' : 'workspace-success'}>{feedback.message}</p>}
      </div>
    )
  }

  return (
    <>
      <section className="card form-card" aria-labelledby="local-backup">
        <h2 id="local-backup">On this device</h2>
        <p className="workspace-hint">Save an encrypted file or restore a file you saved earlier.</p>
        <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={saveLocal}>
          <Download size={18} aria-hidden="true" /> Download backup
        </button>
        <form className="expense-form backup-restore" onSubmit={inspectLocal}>
          <h3>Restore from a local file</h3>
          <label>Backup file<input name="file" type="file" accept=".json,application/json" required
            onChange={() => clearPreview('local')} /></label>
          <BackupPin />
          <button className="secondary-button" type="submit" disabled={Boolean(busy)}><Upload size={18} aria-hidden="true" /> Preview local backup</button>
        </form>
        {confirmation('local')}
        {status('local')}
      </section>
      <section className="card form-card" aria-labelledby="drive-backup">
        <h2 id="drive-backup">Google Drive</h2>
        <p className="workspace-hint">Save encrypted backups to Google Drive. Connect the same Google account to find and restore them.</p>
        <details className="backup-config" open={!clientId || undefined}>
          <summary>Google connection settings</summary>
          <form className="expense-form" onSubmit={saveClient}>
            <label>Google OAuth Web client ID<input name="clientId" type="text" maxLength={200}
              defaultValue={clientId} pattern={clientIdPattern} placeholder="…apps.googleusercontent.com" required /></label>
            <p className="workspace-hint">Enable the Google Drive API and add {window.location.origin} as an authorized JavaScript origin in Google Cloud.</p>
            <div className="workspace-actions">
              <button className="secondary-button" type="submit" disabled={Boolean(busy)}>Save client ID</button>
              <a href={setupGuide} target="_blank" rel="noreferrer">Google setup guide</a>
            </div>
          </form>
        </details>
        {clientId && <button className="secondary-button" type="button" onClick={connect} disabled={Boolean(busy)}>
          {grant ? 'Reconnect Google' : 'Connect Google'}
        </button>}
        {status('google')}
        {grant && <>
          <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={saveDrive}>
            <CloudUpload size={18} aria-hidden="true" /> Back up to Google Drive
          </button>
          {driveLink && <a href={driveLink} target="_blank" rel="noreferrer">Open backup in Google Drive</a>}
          <div className="backup-restore backup-drive-restore">
            <h3>Restore from Google Drive</h3>
            <div className="workspace-actions">
              <button className="secondary-button" type="button" disabled={Boolean(busy)} onClick={() => loadDriveFiles()}>
                {driveFiles ? 'Refresh backups' : 'Find backups'}
              </button>
              {cursor && <button className="secondary-button" type="button" disabled={Boolean(busy)}
                onClick={() => loadDriveFiles(cursor)}>Load more</button>}
            </div>
            {driveFiles?.length ? (
              <form className="expense-form" onSubmit={inspectDrive}>
                <label>Backup<select name="fileId" required defaultValue="" onChange={() => clearPreview('drive')}>
                  <option value="" disabled>Choose a backup</option>
                  {driveFiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                <BackupPin />
                <button className="secondary-button" type="submit" disabled={Boolean(busy)}>
                  <CloudDownload size={18} aria-hidden="true" /> Preview Drive backup
                </button>
              </form>
            ) : driveFiles && <p className="workspace-hint">No backups found for this Google account.</p>}
          </div>
        </>}
        {confirmation('drive')}
        {status('drive')}
      </section>
      <details className="card form-card sheets-backup">
        <summary>Google Sheets backups</summary>
        <p className="workspace-hint">Connect Google above and enable the Google Sheets API to use sheet backups.</p>
        {grant && <>
          <button className="secondary-button" type="button" disabled={Boolean(busy)} onClick={saveSheet}>Back up to Google Sheets</button>
          {sheetLink && <a href={sheetLink} target="_blank" rel="noreferrer">Open backup in Google Sheets</a>}
          <form className="expense-form backup-restore" onSubmit={inspectSheet}>
            <label>Backup sheet link or ID<input name="sheet" required onChange={() => clearPreview('sheets')} /></label>
            <BackupPin />
            <button className="secondary-button" type="submit" disabled={Boolean(busy)}>Preview Sheets backup</button>
          </form>
        </>}
        {confirmation('sheets')}
        {status('sheets')}
      </details>
    </>
  )
}
