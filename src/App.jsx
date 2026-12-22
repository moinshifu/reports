import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { AddButton, AppHeader, DateStepper } from './components/AppShell.jsx'
import { BudgetDialog, ExpenseDetail, QuickAddExpense } from './components/ExpenseDialog.jsx'
import { DailyLedger, HomeOverview, PeriodLedger, SummaryCard } from './components/ExpenseViews.jsx'
import { budgetKey, dateKey, expensesCsv, formatMoney, inPeriod, loadExpenses, loadMonthlyCap, stepDate, storageKey } from './ledger.js'

const units = { Daily: 'day', Monthly: 'month', Yearly: 'year' }

export default function App() {
  const today = dateKey()
  const [date, setDate] = useState(today)
  const [view, setView] = useState('Home')
  const [expenses, setExpenses] = useState(() => loadExpenses(today))
  const [cap, setCap] = useState(loadMonthlyCap)
  const [detail, setDetail] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState(null)
  const visible = view === 'Home' ? [] : inPeriod(expenses, date, view)

  useEffect(() => {
    function sync(event) {
      if (event.key === storageKey || event.key === null) setExpenses(loadExpenses(dateKey()))
      if (event.key === budgetKey || event.key === null) setCap(loadMonthlyCap())
    }
    try {
      if (localStorage.getItem(storageKey) === null) {
        localStorage.setItem(storageKey, JSON.stringify(loadExpenses(dateKey())))
      }
    } catch {
      // Forms report storage errors when the user tries to change the ledger.
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function navigate(nextView, nextDate = date) {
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

  function saveChanges(update) {
    try {
      const nextExpenses = update(loadExpenses(today))
      localStorage.setItem(storageKey, JSON.stringify(nextExpenses))
      setExpenses(nextExpenses)
      return nextExpenses
    } catch {
      return null
    }
  }

  function saveExpense(expense) {
    const editing = Boolean(expense.id)
    const savedExpenses = saveChanges((existing) => {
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

  function deleteExpense(id) {
    if (!saveChanges((existing) => existing.filter((item) => item.id !== id))) return false
    setDetail(null)
    setNotice({ message: 'Expense deleted' })
    return true
  }

  function saveCap(amount) {
    try {
      localStorage.setItem(budgetKey, String(amount))
      setCap(amount)
      setNotice({ message: 'Monthly cap saved' })
      closeDialog()
      return true
    } catch {
      return false
    }
  }

  function exportExpenses() {
    const url = URL.createObjectURL(new Blob([expensesCsv(expenses)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'tallyledger-expenses-' + today + '.csv'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function renderPage() {
    if (detail) {
      return <ExpenseDetail expense={detail} onBack={() => setDetail(null)} onSave={saveExpense} onDelete={deleteExpense} />
    }
    if (dialog?.mode === 'add') {
      return <QuickAddExpense date={dialog.date} today={today} onClose={closeDialog} onSave={saveExpense} />
    }
    return (
      <div className="app-shell">
        <AppHeader view={view} onNavigate={navigate} onAdd={openAdd} />
        <main>
          {view === 'Home' ? (
            <HomeOverview today={today} expenses={expenses} cap={cap} onNavigate={navigate} onSelect={openDetails}
              onAdd={openAdd} onBudget={() => setDialog({ mode: 'budget' })} />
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
      <div className="status-region" role="status">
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
