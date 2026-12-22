import { LockKeyhole, Wallet } from 'lucide-react'
import { useState } from 'react'
import { pinPattern } from '../vault.js'

export default function PinGate({ configured, onUnlock }) {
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

  return (
    <main className="app-shell pin-shell">
      <section className="card pin-card" aria-labelledby="pin-title">
        <span className="brand-icon"><Wallet size={21} aria-hidden="true" /></span>
        <h1 id="pin-title">{configured ? 'Unlock TallyLedger' : 'Protect your ledger'}</h1>
        <p>{configured ? 'Enter your PIN to view your records.' : 'Create an 8 to 12 digit PIN to encrypt and unlock this ledger on this device. Keep it safe so you can restore your backups.'}</p>
        <form className="expense-form" onSubmit={submit}>
          <label>PIN<input name="pin" type="password" inputMode="numeric" pattern={pinPattern} maxLength={12}
            autoComplete={configured ? 'current-password' : 'new-password'} required autoFocus /></label>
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
