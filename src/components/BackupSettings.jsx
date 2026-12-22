import { useEffect, useState } from 'react'
import { CloudDownload, CloudUpload, LockKeyhole } from 'lucide-react'
import { authorizeGoogle, backupSheetId, loadGoogleIdentity, readBackup, writeBackup } from '../googleBackup.js'
import { dateKey } from '../ledger.js'
import { openVault, pinPattern } from '../vault.js'

const configKey = 'tallyledger.google-client-id'
const clientIdPattern = '[A-Za-z0-9_\\-]+[.]apps[.]googleusercontent[.]com'
const setupGuide = 'https://developers.google.com/workspace/sheets/api/quickstart/js'

export default function BackupSettings({ getBackup, onRestore, onLock }) {
  const [clientId, setClientId] = useState(() => localStorage.getItem(configKey) || import.meta.env.VITE_GOOGLE_CLIENT_ID || '')
  const [identity, setIdentity] = useState(null)
  const [grant, setGrant] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [preview, setPreview] = useState(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!clientId) return
    let active = true
    loadGoogleIdentity().then((api) => { if (active) setIdentity(api) })
      .catch((failure) => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [clientId])

  async function run(action) {
    if (busy) return
    setError('')
    setStatus('')
    setBusy(true)
    try {
      await action()
    } catch (failure) {
      setError(failure.name === 'OperationError'
        ? 'That PIN did not unlock the backup.'
        : failure.message || 'The operation could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  function saveClient(event) {
    event.preventDefault()
    const value = new FormData(event.currentTarget).get('clientId').trim()
    if (!new RegExp('^' + clientIdPattern + '$').test(value)) {
      setError('Enter a Google OAuth Web client ID ending in .apps.googleusercontent.com.')
      return
    }
    try {
      localStorage.setItem(configKey, value)
      setError('')
      setGrant(null)
      setPreview(null)
      setClientId(value)
      setStatus('Google client ID saved.')
    } catch {
      setError('The Google client ID could not be saved.')
    }
  }

  function connect() {
    return run(async () => {
      if (!identity) {
        setIdentity(await loadGoogleIdentity())
        setStatus('Google sign-in is ready. Select Connect Google again.')
        return
      }
      setGrant(await authorizeGoogle(identity, clientId))
      setStatus('Google Sheets connected.')
    })
  }

  function accessToken() {
    if (!grant || grant.expires <= Date.now()) {
      setGrant(null)
      throw new Error('Connect Google again to continue.')
    }
    return grant.token
  }

  function backup() {
    return run(async () => {
      setLink('')
      setLink(await writeBackup(accessToken(), getBackup(), dateKey()))
      setStatus('Backup saved to Google Sheets.')
    })
  }

  function inspectBackup(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { sheet, pin } = Object.fromEntries(new FormData(form))
    return run(async () => {
      setPreview(null)
      const id = backupSheetId(sheet)
      if (!id) throw new Error('Enter a Google Sheets link or spreadsheet ID.')
      const raw = await readBackup(accessToken(), id)
      const { data } = await openVault(pin, raw)
      form.elements.pin.value = ''
      setPreview(data)
    })
  }

  function restore() {
    return run(async () => {
      if (!await onRestore(preview)) throw new Error('The backup could not be restored. Your local data is unchanged.')
      setPreview(null)
      setStatus('Backup restored.')
    })
  }

  return (
    <>
      <section className="card form-card">
        <h2>PIN protection</h2>
        <p className="workspace-hint">Your PIN unlocks this ledger on this device.</p>
        <button className="secondary-button" type="button" onClick={onLock}><LockKeyhole size={16} aria-hidden="true" /> Lock ledger</button>
      </section>
      <section className="card form-card">
        <h2>Google Sheets backup</h2>
        <p className="workspace-hint">Each backup creates a new sheet with an encrypted copy of your ledger. Keep the sheet link and the PIN you used at the time.</p>
        <form className="expense-form" onSubmit={saveClient}>
          <label>Google OAuth Web client ID<input name="clientId" type="text" maxLength={200}
            defaultValue={clientId} pattern={clientIdPattern} placeholder="…apps.googleusercontent.com" required /></label>
          {!clientId && <p className="workspace-hint">Enable the Google Sheets API and add {window.location.origin} as an authorized JavaScript origin in Google Cloud.</p>}
          <div className="workspace-actions">
            <button className="secondary-button" type="submit" disabled={busy}>Save client ID</button>
            <a href={setupGuide} target="_blank" rel="noreferrer">Google setup guide</a>
          </div>
        </form>
        {clientId && <button className="secondary-button" type="button" onClick={connect} disabled={busy}>
          {grant ? 'Reconnect Google' : 'Connect Google'}
        </button>}
        {grant && <>
          <button className="primary-button" type="button" disabled={busy} onClick={backup}><CloudUpload size={18} aria-hidden="true" /> Back up to Google Sheets</button>
          {link && <a href={link} target="_blank" rel="noreferrer">Open backup in Google Sheets</a>}
          <form className="expense-form backup-restore" onSubmit={inspectBackup}>
            <label>Backup sheet link or ID<input name="sheet" required onChange={() => setPreview(null)} /></label>
            <label>PIN used when creating the backup<input name="pin" type="password" inputMode="numeric"
              autoComplete="off" pattern={pinPattern} maxLength={12} required /></label>
            <button className="secondary-button" type="submit" disabled={busy}><CloudDownload size={18} aria-hidden="true" /> Preview backup</button>
          </form>
        </>}
        {preview && <div className="restore-preview">
          <strong>{preview.expenses.length} expense records found</strong>
          <p>Restoring replaces the expenses, budget, profile, and finance entries on this device.</p>
          <div className="workspace-actions">
            <button className="danger-button" type="button" onClick={restore} disabled={busy}>Replace with backup</button>
            <button className="secondary-button" type="button" onClick={() => setPreview(null)} disabled={busy}>Cancel</button>
          </div>
        </div>}
        {busy && <p className="workspace-hint" role="status">Working…</p>}
        {status && <p className="workspace-success" role="status">{status}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
    </>
  )
}
