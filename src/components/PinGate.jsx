import { LockKeyhole, ScanFace, Wallet } from 'lucide-react'
import { useState } from 'react'
import { pinPattern } from '../vault.js'

export default function PinGate({ configured, onUnlock, onDeviceUnlock }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const { pin, confirmation } = Object.fromEntries(new FormData(form))
    if (!configured && pin !== confirmation) {
      setError('The PINs must match.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await onUnlock(pin)
    } catch (failure) {
      form.reset()
      setError(failure.name === 'OperationError'
        ? 'That PIN did not unlock the ledger.'
        : failure.message || 'The ledger could not be opened.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyDevice() {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await onDeviceUnlock()
    } catch (failure) {
      setError(failure.name === 'NotAllowedError' || failure.name === 'OperationError'
        ? 'Device verification could not unlock the ledger. Try again or use your recovery PIN.'
        : failure.message || 'Device unlock could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="app-shell pin-shell">
      <section className="card pin-card" aria-labelledby="pin-title">
        <span className="brand-icon"><Wallet size={21} aria-hidden="true" /></span>
        <h1 id="pin-title">{configured ? 'Unlock TallyLedger' : 'Protect your ledger'}</h1>
        <p>{configured ? (onDeviceUnlock ? 'Verify on this device or enter your recovery PIN.' : 'Enter your recovery PIN to view your records.')
          : 'Create an 8 to 12 digit PIN to encrypt this ledger. Keep it safe so you can restore your backups.'}</p>
        {configured && onDeviceUnlock && <button className="primary-button" type="button" onClick={verifyDevice} disabled={busy}>
          <ScanFace size={17} aria-hidden="true" /> Unlock with device
        </button>}
        <form className="expense-form" onSubmit={submit}>
          <label>Recovery PIN<input name="pin" type="password" inputMode="numeric" pattern={pinPattern} maxLength={12}
            autoComplete={configured ? 'current-password' : 'new-password'} required autoFocus={!onDeviceUnlock} /></label>
          {!configured && <label>Confirm PIN<input name="confirmation" type="password" inputMode="numeric"
            pattern={pinPattern} maxLength={12} autoComplete="new-password" required /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>
            <LockKeyhole size={17} aria-hidden="true" /> {busy ? 'Please wait…' : configured ? 'Unlock ledger' : 'Set PIN'}
          </button>
        </form>
      </section>
    </main>
  )
}
