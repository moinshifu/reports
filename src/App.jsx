import { useEffect, useRef, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { AddButton, AppHeader, BottomNav, DateStepper } from './components/AppShell.jsx'
import { BudgetDialog, ExpenseDetail, QuickAddExpense } from './components/ExpenseDialog.jsx'
import { DailyLedger, HomeOverview, PeriodLedger, SummaryCard } from './components/ExpenseViews.jsx'
import PinGate from './components/PinGate.jsx'
import { isWorkspacePage, WorkspaceLinks, WorkspacePage } from './components/Workspace.jsx'
import { downloadFile } from './download.js'
import { dateKey, expensesCsv, formatMoney, inPeriod, stepDate } from './ledger.js'
import { openDeviceKey, passkeyStorageKey, readPasskey } from './passkeys.js'
import {
  createVault, initialData, openVault, openVaultWithKey, removeLegacyData, rotateVaultPin, seal, vaultKey, writeVault,
} from './vault.js'

const units = { Daily: 'day', Monthly: 'month', Yearly: 'year' }

function currentView() {
  const hash = window.location.hash.slice(1)
  return isWorkspacePage(hash) ? hash : 'Home'
}

export default function App() {
  const [session, setSession] = useState(null)
  const activeSession = useRef(null)
  const [passkey, setPasskey] = useState(readPasskey)
  const [configured, setConfigured] = useState(() => {
    try { return localStorage.getItem(vaultKey) !== null } catch { return false }
  })

  function publish(next) {
    activeSession.current = next
    setSession(next)
  }

  useEffect(() => {
    function sync(event) {
      if (event.key === passkeyStorageKey || event.key === vaultKey || event.key === null) setPasskey(readPasskey())
      if (event.key !== vaultKey && event.key !== null) return
      const raw = localStorage.getItem(vaultKey)
      setConfigured(raw !== null)
      if (activeSession.current && activeSession.current.raw !== raw) publish(null)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  async function unlock(pin) {
    if (!window.crypto?.subtle) throw new Error('Open TallyLedger over HTTPS or localhost to use PIN protection.')
    const raw = localStorage.getItem(vaultKey)
    const next = raw === null ? await createVault(pin, initialData()) : await openVault(pin, raw)
    if (raw === null) {
      await writeVault(next.raw, null)
      setConfigured(true)
      removeLegacyData()
    }
    if (localStorage.getItem(vaultKey) !== next.raw) throw new Error('The ledger changed. Try unlocking again.')
    publish(next)
  }

  async function unlockWithPasskey() {
    const record = readPasskey()
    if (!record) throw new Error('Device unlock is not set up. Enter your recovery PIN.')
    const key = await openDeviceKey(record)
    const raw = localStorage.getItem(vaultKey)
    if (!raw) throw new Error('This browser no longer has a ledger to unlock.')
    const next = await openVaultWithKey(key, raw)
    if (localStorage.getItem(vaultKey) !== raw || readPasskey()?.wrapped !== record.wrapped) {
      throw new Error('The ledger changed. Try unlocking again.')
    }
    publish(next)
  }

  function changePasskey(record) {
    const current = activeSession.current
    if (!current || localStorage.getItem(vaultKey) !== current.raw || (record && record.salt !== current.salt)) {
      throw new Error('The ledger changed or was locked. Unlock it and try again.')
    }
    if (record) localStorage.setItem(passkeyStorageKey, JSON.stringify(record))
    else localStorage.removeItem(passkeyStorageKey)
    setPasskey(record)
  }

  async function changePin(currentPin, newPin) {
    const current = activeSession.current
    if (!current) throw new Error('Unlock the ledger before changing your PIN.')
    const next = await rotateVaultPin(current.raw, currentPin, newPin, () => activeSession.current === current)
    if (activeSession.current === current) publish(next)
    setPasskey(readPasskey())
  }

  async function commit(update) {
    const current = activeSession.current
    if (!current) return null
    try {
      const data = update(current.data)
      const raw = await seal(data, current.key, current.salt)
      await writeVault(raw, current.raw, () => activeSession.current === current)
      if (activeSession.current === current) publish({ ...current, raw, data })
      return data
    } catch {
      return null
    }
  }

  if (!session) return <PinGate key={String(configured)} configured={configured} onUnlock={unlock}
    onDeviceUnlock={passkey && window.PublicKeyCredential ? unlockWithPasskey : undefined} />
  return <Ledger data={session.data} onCommit={commit} onLock={() => publish(null)}
    passkey={passkey} onPasskeyChange={changePasskey} onPinChange={changePin} getBackup={() => activeSession.current.raw} />
}

function Ledger({ data, onCommit, onLock, getBackup, passkey, onPasskeyChange, onPinChange }) {
  const today = dateKey()
  const [date, setDate] = useState(today)
  const [view, setView] = useState(currentView)
  const [detail, setDetail] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState(null)
  const { expenses, cap } = data
  const visible = units[view] ? inPeriod(expenses, date, view) : []
  const showBottomNav = !detail && dialog?.mode !== 'add'

  useEffect(() => {
    function followLocation() {
      setView(currentView())
      setDialog(null)
      setDetail(null)
      setNotice(null)
    }
    window.addEventListener('hashchange', followLocation)
    return () => window.removeEventListener('hashchange', followLocation)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function navigate(nextView, nextDate = date) {
    const hash = isWorkspacePage(nextView) ? '#' + nextView : ''
    if (window.location.hash !== hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search + hash)
    }
    setNotice(null)
    setView(nextView)
    setDate(nextDate)
    window.scrollTo(0, 0)
  }

  function openAdd() {
    const prefixLength = { Daily: 10, Monthly: 7, Yearly: 4 }[view]
    const currentPeriod = view === 'Home' || date.slice(0, prefixLength) === today.slice(0, prefixLength)
    setNotice(null)
    setDialog({ mode: 'add', date: currentPeriod ? today : date })
    window.scrollTo(0, 0)
  }

  function openDetails(expense) {
    setNotice(null)
    setDetail(expense)
    window.scrollTo(0, 0)
  }

  function closeDialog() {
    setDialog(null)
  }

  async function saveChanges(update) {
    const next = await onCommit((current) => ({ ...current, expenses: update(current.expenses) }))
    return next?.expenses
  }

  async function saveExpense(expense) {
    const editing = Boolean(expense.id)
    const savedExpenses = await saveChanges((existing) => {
      if (!editing) return [{ ...expense, id: String(crypto.getRandomValues(new BigUint64Array(1))[0]) }, ...existing]
      if (!existing.some((item) => item.id === expense.id)) throw new Error('Expense was removed')
      return existing.map((item) => item.id === expense.id ? expense : item)
    })
    if (!savedExpenses) {
      setNotice(null)
      return false
    }
    const record = editing ? expense : savedExpenses[0]
    if (editing) setDetail(null)
    else closeDialog()
    navigate('Daily', record.date)
    setNotice({
      message: editing ? 'Expense updated' : 'Expense recorded',
      description: formatMoney(record.amount) + ' · ' + record.category,
      expenseId: record.id,
    })
    return true
  }

  async function deleteExpense(id) {
    if (!await saveChanges((existing) => existing.filter((item) => item.id !== id))) return false
    setDetail(null)
    setNotice({ message: 'Expense deleted' })
    return true
  }

  async function saveCap(amount) {
    if (!await onCommit((current) => ({ ...current, cap: amount }))) return false
    setNotice({ message: 'Monthly cap saved' })
    closeDialog()
    return true
  }

  function exportExpenses() {
    downloadFile(expensesCsv(expenses), 'tallyledger-expenses-' + today + '.csv', 'text/csv;charset=utf-8')
  }

  function renderPage() {
    if (detail) {
      return <ExpenseDetail expense={detail} onBack={() => setDetail(null)} onSave={saveExpense} onDelete={deleteExpense} />
    }
    if (dialog?.mode === 'add') {
      return <QuickAddExpense date={dialog.date} today={today} onClose={closeDialog} onSave={saveExpense} />
    }
    if (isWorkspacePage(view)) {
      return <WorkspacePage key={view} view={view} data={data} onCommit={onCommit} onNavigate={navigate}
        onLock={onLock} getBackup={getBackup} passkey={passkey} onPasskeyChange={onPasskeyChange} onPinChange={onPinChange} />
    }
    return (
      <div className="app-shell ledger-shell">
        <AppHeader view={view} onNavigate={navigate} onAdd={openAdd} onLock={onLock} profileName={data.profile.name} />
        <main>
          {view === 'Home' ? (
            <HomeOverview today={today} expenses={expenses} cap={cap} onNavigate={navigate} onSelect={openDetails}
              onAdd={openAdd} onBudget={() => setDialog({ mode: 'budget' })} showSnapshots={data.homeSections?.snapshots !== false}
              workspace={<WorkspaceLinks data={data} onNavigate={navigate} />} />
          ) : (
            <>
              <DateStepper view={view} date={date} today={today}
                onStep={(offset) => setDate(stepDate(date, view, offset))} onCurrent={() => setDate(dateKey())} />
              <SummaryCard title={view + ' total'} expenses={visible} unit={units[view]} />
              {view === 'Daily' ? (
                <DailyLedger expenses={visible} onSelect={openDetails} onAdd={openAdd} onMonth={() => navigate('Monthly')}
                  highlightedId={notice?.expenseId} />
              ) : (
                <PeriodLedger view={view} expenses={visible} onSelect={openDetails} onNavigate={navigate} onAdd={openAdd} />
              )}
            </>
          )}
        </main>
        <AddButton onClick={openAdd} />
        {dialog?.mode === 'budget' && <BudgetDialog cap={cap} onClose={closeDialog} onSave={saveCap} onExport={exportExpenses} />}
      </div>
    )
  }

  return (
    <>
      {renderPage()}
      {showBottomNav && <BottomNav view={view} onNavigate={navigate} />}
      <div className={'status-region' + (showBottomNav ? ' status-above-navigation' : '')} role="status">
        {notice && <div className={notice.description ? 'toast toast-expense' : 'toast'}>
          <CircleCheck size={21} aria-hidden="true" />
          <div>
            <strong>{notice.message}</strong>
            {notice.description && <p>{notice.description}</p>}
          </div>
        </div>}
      </div>
    </>
  )
}
