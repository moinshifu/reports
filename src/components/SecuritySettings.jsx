import { KeyRound, LockKeyhole, ScanFace } from 'lucide-react'
import { useEffect, useState } from 'react'
import { bindDeviceCredential, createDeviceCredential, platformPasskeyAvailable } from '../passkeys.js'
import { pinPattern, preparePasskeyKey } from '../vault.js'

export default function SecuritySettings({ passkey, getBackup, onPasskeyChange, onPinChange, onLock }) {
  const [available, setAvailable] = useState(null)
  const [setup, setSetup] = useState(null)
  const [credential, setCredential] = useState(null)
  const [changingPin, setChangingPin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let active = true
    platformPasskeyAvailable().then((supported) => { if (active) setAvailable(supported) })
      .catch(() => { if (active) setAvailable(false) })
    return () => { active = false }
  }, [])

  async function run(action) {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await action()
    } catch (failure) {
      setError(failure.name === 'NotAllowedError' ? 'Device verification was canceled or unavailable.'
        : failure.name === 'OperationError' ? 'That PIN did not unlock this ledger.'
          : failure.message || 'The change could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  function confirmPin(event) {
    event.preventDefault()
    const form = event.currentTarget
    const pin = new FormData(form).get('pin')
    return run(async () => {
      const prepared = await preparePasskeyKey(pin, getBackup())
      form.reset()
      setSetup(prepared)
    })
  }

  function enable() {
    return run(async () => {
      const next = credential ?? await createDeviceCredential()
      if (!credential && !next.secret) {
        setCredential(next)
        return
      }
      onPasskeyChange(await bindDeviceCredential(next, setup))
      setSetup(null)
      setCredential(null)
      setStatus('Device unlock enabled.')
    })
  }

  function savePin(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { currentPin, newPin, confirmation } = Object.fromEntries(new FormData(form))
    return run(async () => {
      if (newPin !== confirmation) throw new Error('The new PINs must match.')
      await onPinChange(currentPin, newPin)
      form.reset()
      setChangingPin(false)
      setStatus('Recovery PIN changed.')
    })
  }

  return (
    <section className="card form-card">
      <h2>Ledger protection</h2>
      <p className="workspace-hint">Use Face ID, Touch ID, or another device verification method with a compatible passkey. Keep your recovery PIN for Google Sheets backups.</p>
      {!changingPin && (passkey ? (
        <button className="secondary-button" type="button" disabled={busy} onClick={() => run(() => {
          onPasskeyChange(null)
          setStatus('Device unlock turned off.')
        })}>Turn off device unlock</button>
      ) : available && (
        setup ? (
          <div className="workspace-actions">
            <button className="primary-button" type="button" disabled={busy} onClick={enable}>
              <ScanFace size={17} aria-hidden="true" /> {credential ? 'Confirm passkey' : 'Enable device unlock'}
            </button>
            <button className="secondary-button" type="button" disabled={busy} onClick={() => {
              setSetup(null)
              setCredential(null)
              setError('')
            }}>Cancel</button>
          </div>
        ) : (
          <form className="expense-form" onSubmit={confirmPin}>
            <label>Recovery PIN<input name="pin" type="password" inputMode="numeric" autoComplete="current-password"
              pattern={pinPattern} maxLength={12} required /></label>
            <button className="secondary-button" type="submit" disabled={busy}>Set up device unlock</button>
          </form>
        )
      ))}
      {!changingPin && available === false && !passkey && <p className="workspace-hint">Device unlock is unavailable in this browser.</p>}
      {changingPin ? (
        <form className="expense-form" onSubmit={savePin}>
          <h3>Change recovery PIN</h3>
          <p className="workspace-hint">Choose a new PIN with 8 to 12 digits. Existing backups still use their original PIN.</p>
          {passkey && <p className="workspace-hint">You’ll need to set up device unlock again after changing your PIN.</p>}
          <label>Current PIN<input name="currentPin" type="password" inputMode="numeric" autoComplete="current-password"
            pattern={pinPattern} maxLength={12} required /></label>
          <label>New PIN<input name="newPin" type="password" inputMode="numeric" autoComplete="new-password"
            pattern={pinPattern} maxLength={12} required /></label>
          <label>Confirm new PIN<input name="confirmation" type="password" inputMode="numeric" autoComplete="new-password"
            pattern={pinPattern} maxLength={12} required /></label>
          <div className="workspace-actions">
            <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new PIN'}</button>
            <button className="secondary-button" type="button" disabled={busy} onClick={() => {
              setChangingPin(false)
              setError('')
            }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="secondary-button" type="button" disabled={busy} onClick={() => {
          setSetup(null)
          setCredential(null)
          setError('')
          setStatus('')
          setChangingPin(true)
        }}><KeyRound size={16} aria-hidden="true" /> Change recovery PIN</button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="workspace-success" role="status">{status}</p>}
      <button className="secondary-button" type="button" onClick={onLock}><LockKeyhole size={16} aria-hidden="true" /> Lock ledger</button>
    </section>
  )
}
