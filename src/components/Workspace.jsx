import { useState } from 'react'
import {
  ArrowLeft, Banknote, Building2, CalendarClock, ChevronRight, CreditCard, Landmark, Pencil, Plus, Settings, Trash2, UserRound,
} from 'lucide-react'
import { dateKey, formatMoney, formatShortDay, parseAmount } from '../ledger.js'
import BackupSettings from './BackupSettings.jsx'

const modules = {
  emis: { title: 'EMIs', singular: 'EMI', hint: 'Installments due', amount: 'Installment amount', Icon: CalendarClock, color: '#7e22ce', due: true },
  loans: { title: 'Loans', singular: 'loan', hint: 'Loan payments due', amount: 'Payment amount', Icon: Landmark, color: '#0369a1', due: true },
  accounts: { title: 'Accounts', singular: 'account', hint: 'Account balances', amount: 'Balance', Icon: Building2, color: '#0f766e' },
  cash: { title: 'Cash balances', singular: 'cash balance', hint: 'Cash on hand', amount: 'Balance', Icon: Banknote, color: '#15803d' },
  cards: { title: 'Credit cards', singular: 'card payment', hint: 'Upcoming card payments', amount: 'Amount due', Icon: CreditCard, color: '#be185d', due: true },
  profile: { title: 'Profile', hint: 'Your name and email', Icon: UserRound, color: '#1d4ed8' },
  settings: { title: 'Settings', hint: 'PIN lock and backups', Icon: Settings, color: '#475569' },
}

export function isWorkspacePage(view) {
  return Object.hasOwn(modules, view)
}

export function WorkspaceLinks({ data, onNavigate }) {
  return (
    <section className="ledger-section" aria-labelledby="workspace-modules">
      <div className="section-heading"><h2 id="workspace-modules">Manage finances</h2></div>
      <div className="workspace-grid">
        {Object.entries(modules).map(([kind, { title, hint, Icon, color, due }]) => {
          const next = due && data.finance[kind].filter(({ paid }) => !paid).map(({ dueDate }) => dueDate).sort()[0]
          return (
            <a className="workspace-link card" key={kind} href={'#' + kind} onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              onNavigate(kind)
            }}>
              <span className="category-icon" style={{ '--category-color': color }}><Icon size={18} aria-hidden="true" /></span>
              <span><strong>{title}</strong><span>{next ? 'Next · ' + formatShortDay(next) : hint}</span></span>
              <ChevronRight size={15} aria-hidden="true" />
            </a>
          )
        })}
      </div>
    </section>
  )
}

function Profile({ profile, onCommit }) {
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const { name, email } = Object.fromEntries(new FormData(event.currentTarget))
    if (!name.trim()) {
      setError(true)
      setStatus('Enter your name.')
      return
    }
    setStatus('')
    setError(false)
    setSaving(true)
    const saved = await onCommit((data) => ({ ...data, profile: { name: name.trim(), email: email.trim() } }))
    setSaving(false)
    setError(!saved)
    setStatus(saved ? 'Profile saved.' : 'The profile could not be saved.')
  }

  return (
    <form className="card form-card expense-form" onSubmit={submit}>
      <label>Name<input name="name" autoComplete="name" maxLength={100} defaultValue={profile.name} required /></label>
      <label>Email <span className="optional">(optional)</span><input name="email" type="email" autoComplete="email" maxLength={254} defaultValue={profile.email} /></label>
      <button className="primary-button" type="submit" disabled={saving}>Save profile</button>
      {status && <p className={error ? 'form-error' : 'workspace-success'} role={error ? 'alert' : 'status'}>{status}</p>}
    </form>
  )
}

function FinanceList({ config, kind, entries, onCommit }) {
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { singular, due, amount: amountLabel } = config
  const today = dateKey()
  const unpaid = entries.filter(({ paid }) => !paid)
  const total = unpaid.reduce((sum, entry) => sum + entry.amount, 0)
  const ordered = due ? [...entries].sort((a, b) => Number(a.paid) - Number(b.paid) || a.dueDate.localeCompare(b.dueDate)) : entries

  function updateEntries(update) {
    return onCommit((data) => ({
      ...data, finance: { ...data.finance, [kind]: update(data.finance[kind]) },
    }))
  }

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const value = fields.amount.trim()
    const number = parseAmount(due ? value : value.replace(/^-/, ''))
    const amount = !due && value.startsWith('-') ? -number : number
    if (!fields.name.trim() || (!number && (due || !/^-?0+(?:[.,]0{1,2})?$/.test(value)))) {
      setError(due ? 'Enter a name and an amount greater than zero.' : 'Enter a name and a valid balance.')
      return
    }
    const entry = {
      id: editing.id ?? crypto.randomUUID(), name: fields.name.trim(), amount,
      note: fields.note.trim(), dueDate: fields.dueDate || '', paid: fields.paid === 'on',
    }
    setSaving(true)
    setError('')
    const saved = await updateEntries((list) => editing.id
      ? list.map((item) => item.id === entry.id ? entry : item)
      : [...list, entry])
    setSaving(false)
    if (saved) setEditing(null)
    else setError('The entry could not be saved.')
  }

  async function remove(id) {
    if (saving) return
    setSaving(true)
    setError('')
    const saved = await updateEntries((list) => list.filter((entry) => entry.id !== id))
    setSaving(false)
    if (saved) setRemoving(null)
    else setError('The entry could not be removed.')
  }

  return (
    <>
      <section className="card summary-card">
        <div className="summary-line"><h2>{due ? 'Total unpaid' : 'Total balance'}</h2></div>
        <div className="summary-values"><p>{formatMoney(total)}</p></div>
      </section>
      {editing ? (
        <form className="card form-card expense-form" onSubmit={submit}>
          <h2>{editing.id ? 'Edit ' : 'Add '}{singular}</h2>
          <label>Name<input name="name" maxLength={100} defaultValue={editing.name} required /></label>
          <label>{amountLabel} (₹)<input name="amount" maxLength={11} inputMode="decimal"
            defaultValue={editing.id ? (editing.amount / 100).toFixed(2) : ''} required /></label>
          {due && <>
            <label>Due date<input name="dueDate" type="date" min="0001-01-01" max="9999-12-31" defaultValue={editing.dueDate || today} required /></label>
            <label className="workspace-check"><input name="paid" type="checkbox" defaultChecked={editing.paid} /> Paid</label>
          </>}
          <label>Note <span className="optional">(optional)</span><textarea name="note" rows={2} maxLength={500} defaultValue={editing.note} /></label>
          <div className="workspace-actions">
            <button className="primary-button" type="submit" disabled={saving}>Save {singular}</button>
            <button className="secondary-button" type="button" disabled={saving} onClick={() => { setEditing(null); setError('') }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="primary-button" type="button" onClick={() => { setEditing({}); setRemoving(null); setError('') }}>
          <Plus size={18} aria-hidden="true" /> Add {singular}
        </button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {ordered.length ? (
        <ul className="workspace-entries">
          {ordered.map((entry) => (
            <li className="card form-card" key={entry.id}>
              <div className="workspace-entry-heading">
                <strong>{entry.name}</strong><span className="row-amount">{formatMoney(entry.amount)}</span>
              </div>
              {due && <p className="workspace-hint">{entry.paid ? 'Paid' : entry.dueDate < today ? 'Overdue' : 'Due'} · {formatShortDay(entry.dueDate)}</p>}
              {entry.note && <p className="workspace-hint">{entry.note}</p>}
              {removing === entry.id ? (
                <div className="workspace-actions">
                  <button className="danger-button" type="button" disabled={saving} onClick={() => remove(entry.id)}>Remove entry</button>
                  <button className="secondary-button" type="button" disabled={saving} onClick={() => setRemoving(null)}>Cancel</button>
                </div>
              ) : (
                <div className="workspace-actions">
                  <button className="text-button" type="button" disabled={Boolean(editing) || saving} onClick={() => { setEditing(entry); setError('') }}>
                    <Pencil size={15} aria-hidden="true" /> Edit
                  </button>
                  <button className="text-button" type="button" disabled={Boolean(editing) || saving} onClick={() => { setRemoving(entry.id); setError('') }}>
                    <Trash2 size={15} aria-hidden="true" /> Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <div className="card empty-state">No entries yet</div>}
    </>
  )
}

export function WorkspacePage({ view, data, onCommit, onHome, onLock, getBackup }) {
  const config = modules[view]
  return (
    <div className="app-shell detail-shell">
      <header className="detail-header">
        <button className="icon-button" type="button" aria-label="Back to home" onClick={onHome}><ArrowLeft size={20} aria-hidden="true" /></button>
        <div><h1>{config.title}</h1></div>
      </header>
      <main className="detail-main workspace-main">
        {view === 'settings' ? (
          <BackupSettings getBackup={getBackup} onRestore={(backup) => onCommit(() => backup)} onLock={onLock} />
        ) : view === 'profile' ? (
          <Profile profile={data.profile} onCommit={onCommit} />
        ) : (
          <FinanceList key={view} config={config} kind={view} entries={data.finance[view]} onCommit={onCommit} />
        )}
      </main>
    </div>
  )
}
