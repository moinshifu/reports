import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, Download, Mic, Trash2, X } from 'lucide-react'
import { categories, currentTime, dayCaption, formatDay, formatShortDay, formatTime, methods, parseAmount } from '../ledger.js'
import { CategoryIcon } from './ExpenseViews.jsx'

const amountPresets = [15, 25, 50, 100]
const categoryNames = Object.keys(categories)

function ChoiceGroup({ name, label, options, selected, segmented, icons }) {
  const style = segmented ? ' choices-segmented' : icons ? ' choices-tiles' : ''
  return (
    <fieldset className="choice-group">
      <legend>{label}</legend>
      <div className={'choices' + style}>
        {options.map((option) => (
          <label key={option}>
            <input type="radio" name={name} value={option} defaultChecked={option === selected} />
            <span>{icons && <CategoryIcon category={option} />}{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function DescriptionField({ defaultValue, required = false }) {
  const input = useRef(null)
  const session = useRef(null)
  const [listening, setListening] = useState(false)
  const [feedback, setFeedback] = useState('')
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

  useEffect(() => () => {
    const active = session.current
    session.current = null
    active?.abort()
  }, [])

  function dictate() {
    if (session.current) {
      session.current.stop()
      return
    }
    const recognition = new SpeechRecognition()
    session.current = recognition
    recognition.lang = document.documentElement.lang || 'en-US'
    recognition.onresult = (event) => {
      if (session.current !== recognition) return
      const transcript = event.results[event.resultIndex][0].transcript.trim()
      if (!transcript) return
      input.current.value = [input.current.value.trim(), transcript].filter(Boolean).join(' ').slice(0, input.current.maxLength)
    }
    recognition.onerror = () => {
      if (session.current === recognition) setFeedback('Dictation unavailable. Type your description.')
    }
    recognition.onend = () => {
      if (session.current !== recognition) return
      session.current = null
      setListening(false)
    }
    try {
      recognition.start()
      setFeedback('')
      setListening(true)
    } catch {
      session.current = null
      setFeedback('Dictation unavailable. Type your description.')
    }
  }

  return (
    <div className="description-field">
      <div className="description-heading">
        <label htmlFor="expense-description">Description or note</label>
        {SpeechRecognition && <span role="status">{feedback || (listening ? 'Listening…' : 'Tap mic to speak')}</span>}
      </div>
      <div className={'description-input' + (SpeechRecognition ? ' with-mic' : '')}>
        <input id="expense-description" ref={input} name="merchant" maxLength={100}
          placeholder="e.g. Packaging boxes or client lunch" defaultValue={defaultValue} required={required} />
        {SpeechRecognition && <button className="icon-button quick-add" type="button" aria-label="Dictate description"
          aria-pressed={listening} title="Use your browser’s speech service" onClick={dictate}><Mic size={18} aria-hidden="true" /></button>}
      </div>
    </div>
  )
}

function ExpenseForm({ expense, date, today, onSave, onDelete }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [selectedDate, setSelectedDate] = useState(expense?.date ?? date)
  const amountField = useRef(null)
  const dateCaption = !expense && dayCaption(selectedDate, today)
  const categoryOptions = expense ? [...new Set([...categoryNames, expense.category])] : categoryNames
  const methodOptions = [...new Set([...methods, expense?.method].filter(Boolean))]

  function addPreset(rupees) {
    const value = ((parseAmount(amountField.current.value) + rupees * 100) / 100).toFixed(2)
    if (!parseAmount(value)) return
    amountField.current.value = value
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const merchant = data.merchant.trim() || (!expense ? data.category + ' Expense' : '')
    const amount = parseAmount(data.amount)
    if (!merchant || !amount) {
      setError(expense ? 'Enter a description and an amount greater than zero, with up to two decimal places.'
        : 'Enter an amount greater than zero, with up to two decimal places.')
      return
    }
    setSaving(true)
    const success = await onSave({ ...data, id: expense?.id, merchant, amount, note: data.note.trim() })
    if (!success) {
      setError('The expense could not be saved. Your entry is still here.')
      setSaving(false)
    }
  }

  async function remove() {
    if (saving) return
    setSaving(true)
    if (!await onDelete(expense.id)) {
      setError('The expense could not be deleted. Try again.')
      setSaving(false)
    }
  }

  const noteField = <label>Note <span className="optional">(optional)</span><textarea name="note" rows={1} maxLength={500}
    placeholder="Add a note" defaultValue={expense?.note} /></label>
  const dateFields = <>
    <label>Date<input name="date" type="date" min="0001-01-01" max="9999-12-31" required defaultValue={expense?.date ?? date}
      onChange={(event) => { if (event.target.validity.valid) setSelectedDate(event.target.value) }} /></label>
    <label>Time<input name="time" type="time" required defaultValue={expense?.time ?? currentTime()} /></label>
  </>

  return (
    <form className="expense-form detail-form" onSubmit={submit}
      onInvalid={(event) => {
        const dateOptions = event.target.closest('details')
        if (dateOptions) dateOptions.open = true
      }}>
      <div className="form-card card amount-card">
        <label>Amount <span className="optional">(INR)</span>
          <span className="amount-field"><span aria-hidden="true">₹</span>
            <input ref={amountField} name="amount" inputMode="decimal" placeholder="0.00" maxLength={10} required
              defaultValue={expense ? (expense.amount / 100).toFixed(2) : ''} />
          </span>
        </label>
        {!expense && <div className="amount-presets" role="group" aria-label="Quick amount presets">
          {amountPresets.map((amount) => (
            <button key={amount} type="button" onClick={() => addPreset(amount)}>+₹{amount}</button>
          ))}
        </div>}
      </div>
      {expense ? (
        <>
          <div className="form-card card">
            <DescriptionField defaultValue={expense.merchant} required />
            {noteField}
          </div>
          <div className="form-card card">
            <ChoiceGroup name="category" label="Category" options={categoryOptions} selected={expense.category} icons />
            <ChoiceGroup name="method" label="Paid with" options={methodOptions} selected={expense.method} segmented />
            <details className="entry-date">
              <summary>Date and time</summary>
              <div className="form-grid">{dateFields}</div>
            </details>
          </div>
        </>
      ) : (
        <>
          <ChoiceGroup name="category" label="Category" options={categoryOptions} selected="Supplies" icons />
          <DescriptionField />
          <div className="form-card card">
            <details className="quick-entry-date">
              <summary>
                <CalendarDays size={17} aria-hidden="true" />
                <span>{formatDay(selectedDate)}</span>
                {dateCaption && <span className="date-badge">{dateCaption}</span>}
              </summary>
              <div className="form-grid">{dateFields}</div>
              {noteField}
            </details>
            <ChoiceGroup name="method" label="Paid with" options={methodOptions} selected={methods[0]} segmented />
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {expense ? (
        <div className="detail-actions">
          <button className="primary-button" type="submit" disabled={saving}>Save changes</button>
          {confirmDelete ? (
            <div className="delete-confirmation">
              <p className="delete-prompt">Delete this expense from the ledger?</p>
              <div className="dialog-actions">
                <button className="secondary-button" type="button" disabled={saving} onClick={() => setConfirmDelete(false)}>Keep expense</button>
                <button className="danger-button" type="button" disabled={saving} onClick={remove}>Delete expense</button>
              </div>
            </div>
          ) : (
            <button className="delete-link" type="button" disabled={saving} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={17} aria-hidden="true" /> Delete entry
            </button>
          )}
        </div>
      ) : (
        <div className="detail-actions">
          <button className="primary-button" type="submit" disabled={saving}>Record expense</button>
        </div>
      )}
    </form>
  )
}

function ExpensePage({ title, caption, ExitIcon, exitLabel, onExit, children }) {
  const heading = useRef(null)
  useEffect(() => { heading.current.focus() }, [])

  return (
    <div className="app-shell detail-shell">
      <header className="detail-header">
        <button className="icon-button" type="button" aria-label={exitLabel} onClick={onExit}><ExitIcon size={20} aria-hidden="true" /></button>
        <div>
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          {caption && <span>{caption}</span>}
        </div>
      </header>
      <main className="detail-main">{children}</main>
    </div>
  )
}

export function ExpenseDetail({ expense, onBack, onSave, onDelete }) {
  return (
    <ExpensePage title="Expense detail" caption={formatShortDay(expense.date) + ' · ' + formatTime(expense.time)}
      ExitIcon={ArrowLeft} exitLabel="Back to expenses" onExit={onBack}>
      <ExpenseForm expense={expense} onSave={onSave} onDelete={onDelete} />
    </ExpensePage>
  )
}

export function QuickAddExpense({ date, today, onClose, onSave }) {
  return (
    <ExpensePage title="Record expense" ExitIcon={X} exitLabel="Close record expense" onExit={onClose}>
      <ExpenseForm date={date} today={today} onSave={onSave} />
    </ExpensePage>
  )
}

function Dialog({ title, onClose, children }) {
  const dialog = useRef(null)

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="expense-dialog" aria-labelledby="dialog-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dialog-content">
        <header className="dialog-header">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={19} aria-hidden="true" /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function BudgetDialog({ cap, onSave, onExport, onClose }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const amount = parseAmount(new FormData(event.currentTarget).get('cap'))
    if (!amount) {
      setError('Enter a monthly cap greater than zero, with up to two decimal places.')
      return
    }
    setSaving(true)
    if (!await onSave(amount)) {
      setError('The monthly cap could not be saved. Try again.')
      setSaving(false)
    }
  }

  return (
    <Dialog title="Budget & CSV" onClose={onClose}>
      <form className="expense-form" onSubmit={submit}>
        <label>Monthly cap (₹)<input name="cap" inputMode="decimal" maxLength={10} required defaultValue={(cap / 100).toFixed(2)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onExport}><Download size={16} aria-hidden="true" /> Export CSV</button>
          <button className="primary-button" type="submit" disabled={saving}>Save cap</button>
        </div>
      </form>
    </Dialog>
  )
}
