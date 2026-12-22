import { useEffect, useRef } from 'react'
import {
  CalendarDays, CalendarRange, ChartNoAxesColumn, ChevronRight, CirclePlus, Coffee, Download,
  Fuel, GraduationCap, House, Package, Plane, Plug, Receipt, ShoppingBasket, SlidersHorizontal,
  Truck, Wrench, Zap,
} from 'lucide-react'
import { categories, expenseCount, formatDay, formatMoney, formatMonth, formatTime, groupByPeriod, inPeriod, stepDate, summarize } from '../ledger.js'

const categoryIcons = {
  'Petrol/CNG': Fuel, Grocery: ShoppingBasket, Electricity: Plug, 'School/Tuition Fee': GraduationCap, Family: House,
  Supplies: Package, Tools: Wrench, Meals: Coffee, Shipping: Truck, Utilities: Zap, Travel: Plane,
}

export function CategoryIcon({ category }) {
  const Icon = Object.hasOwn(categoryIcons, category) ? categoryIcons[category] : Receipt
  const color = Object.hasOwn(categories, category) ? categories[category] : categories.Other
  return (
    <span className="category-icon" style={{ '--category-color': color }}>
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
    </span>
  )
}

export function SummaryCard({ title, expenses, unit }) {
  const { total, average, breakdown } = summarize(expenses)
  const [top] = breakdown
  return (
    <section className="summary-card card" aria-label={title}>
      <div className="summary-line">
        <h2>{title}</h2>
        <span>{expenseCount(expenses.length)}</span>
      </div>
      <div className="summary-line summary-values">
        <p>{formatMoney(total)}</p>
        <span className="average">Avg {formatMoney(average)}</span>
      </div>
      <div className="breakdown">
        <div className="category-bar" aria-hidden="true">
          {breakdown.map(([category, amount]) => (
            <span key={category} title={category + ' · ' + formatMoney(amount)}
              style={{ flexGrow: amount, backgroundColor: Object.hasOwn(categories, category) ? categories[category] : categories.Other }} />
          ))}
        </div>
        <div className="breakdown-caption">
          {top ? <><span>Top: {top[0]} ({formatMoney(top[1])})</span><span>{Math.round(top[1] / total * 100)}% of {unit}</span></>
            : <span>Category totals appear here as you record expenses.</span>}
        </div>
      </div>
    </section>
  )
}

export function ExpenseList({ expenses, onSelect, compact = false, highlightedId }) {
  const highlightedRow = useRef(null)

  useEffect(() => {
    const row = highlightedRow.current
    if (!row) return
    row.scrollIntoView({ block: 'nearest' })
    row.focus({ preventScroll: true })
  }, [highlightedId])

  return (
    <ul className={compact ? "expense-list compact-list" : "expense-list card"}>
      {expenses.map((expense) => (
        <li key={expense.id}>
          <button className={expense.id === highlightedId ? 'expense-row expense-row-saved' : 'expense-row'}
            ref={expense.id === highlightedId ? highlightedRow : null}
            type="button" onClick={() => onSelect(expense)}>
            <CategoryIcon category={expense.category} />
            <span className="expense-description">
              <span className="merchant">{expense.merchant}</span>
              <span className="expense-meta">
                {expense.category} · {formatTime(expense.time)}{!compact && ' · ' + expense.method}
              </span>
            </span>
            <span className="row-amount">{formatMoney(expense.amount)}</span>
            {!compact && <ChevronRight className="row-chevron" size={16} aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

function EmptyState({ onAdd }) {
  return (
    <div className="empty-state card">
      <CategoryIcon category="Other" />
      <strong>No expenses recorded</strong>
      <button className="text-button" type="button" onClick={onAdd}>Record an expense</button>
    </div>
  )
}

export function DailyLedger({ expenses, onSelect, onAdd, onMonth, highlightedId }) {
  return (
    <section className="ledger-section" aria-labelledby="recorded-expenses">
      <div className="section-heading">
        <h2 id="recorded-expenses">Recorded expenses</h2>
        <button className="text-button" type="button" onClick={onMonth}>View month</button>
      </div>
      {expenses.length ? <ExpenseList expenses={expenses} onSelect={onSelect} highlightedId={highlightedId} /> : <EmptyState onAdd={onAdd} />}
    </section>
  )
}

export function PeriodLedger({ view, expenses, onSelect, onNavigate, onAdd }) {
  const monthly = view === 'Monthly'
  return (
    <section className="ledger-section" aria-labelledby="period-activity">
      <div className="section-heading">
        <h2 id="period-activity">{monthly ? 'Daily activity' : 'Monthly activity'}</h2>
      </div>
      {expenses.length === 0 && <EmptyState onAdd={onAdd} />}
      {monthly ? groupByPeriod(expenses, view).map(([date, items]) => (
        <div className="expense-group" key={date}>
          <button className="group-heading" type="button" onClick={() => onNavigate('Daily', date)}>
            <span>{formatDay(date)}</span>
            <span><span className="row-amount">{formatMoney(summarize(items).total)}</span><ChevronRight size={16} aria-hidden="true" /></span>
          </button>
          <ExpenseList expenses={items} onSelect={onSelect} />
        </div>
      )) : expenses.length > 0 && (
        <ul className="expense-list card">
          {groupByPeriod(expenses, view).map(([date, items]) => (
            <li key={date}>
              <button className="expense-row" type="button" onClick={() => onNavigate('Monthly', date)}>
                <span className="expense-description">
                  <span className="merchant">{formatMonth(date)}</span>
                  <span className="expense-meta">{expenseCount(items.length)}</span>
                </span>
                <span className="row-amount">{formatMoney(summarize(items).total)}</span>
                <ChevronRight className="row-chevron" size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function HomeOverview({ today, expenses, cap, onNavigate, onSelect, onAdd, onBudget, workspace }) {
  const daily = inPeriod(expenses, today, 'Daily')
  const monthly = summarize(inPeriod(expenses, today, 'Monthly')).total
  const yearly = summarize(inPeriod(expenses, today, 'Yearly')).total
  const remaining = cap - monthly
  const percent = Math.round(monthly / cap * 100)
  const lastDay = stepDate(stepDate(today, 'Monthly', 1), 'Daily', -1)
  const daysLeft = Number(lastDay.slice(-2)) - Number(today.slice(-2))
  const entries = [...daily].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 3)
  const snapshots = [
    { period: 'Daily', total: summarize(daily).total, caption: expenseCount(daily.length), Icon: CalendarDays },
    { period: 'Monthly', total: monthly, caption: percent + '% of cap', Icon: CalendarRange },
    { period: 'Yearly', total: yearly, caption: 'FY ' + today.slice(0, 4), Icon: ChartNoAxesColumn },
  ]
  const month = formatMonth(today).split(' ')[0]

  return (
    <>
      <div className="overview-heading">
        <div><h1>Studio Overview</h1><span>{formatDay(today)}</span></div>
        <button className="cap-badge" type="button" onClick={onBudget} aria-label={'Budget settings, ' + percent + '% of cap used'}>
          <SlidersHorizontal size={15} aria-hidden="true" /> Cap {percent}%
        </button>
      </div>
      <section className="summary-card card" aria-label={month + ' spend'}>
        <div className="summary-line summary-values monthly-spend">
          <div><h2>{month} Spend</h2><p>{formatMoney(monthly)}</p></div>
          <span className="average">{formatMoney(Math.abs(remaining))} {remaining >= 0 ? 'left' : 'over'}</span>
        </div>
        <div className="breakdown">
          <progress className="cap-progress" value={Math.min(monthly, cap)} max={cap} aria-label="Monthly cap used" />
          <div className="breakdown-caption">
            <span>Monthly cap {formatMoney(cap)}</span>
            <span className="days-left">{daysLeft} {daysLeft === 1 ? 'day' : 'days'} left</span>
          </div>
        </div>
      </section>
      <section className="ledger-section" aria-labelledby="period-snapshots">
        <div className="section-heading"><h2 id="period-snapshots">Period Snapshots</h2></div>
        <div className="overview-grid">
          {snapshots.map(({ period, total, caption, Icon }) => (
            <button className="overview-card card" type="button" key={period} onClick={() => onNavigate(period, today)}>
              <span className="snapshot-label">{period}<Icon size={16} aria-hidden="true" /></span>
              <strong>{formatMoney(total)}</strong>
              <span className="expense-meta">{caption}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="overview-actions" aria-label="Quick actions">
        {[
          { title: 'Quick Add', caption: 'Log new item', Icon: CirclePlus, action: onAdd },
          { title: 'Budget & CSV', caption: 'Caps & export', Icon: Download, action: onBudget },
        ].map(({ title, caption, Icon, action }) => (
          <button className="overview-action card" type="button" key={title} onClick={action}>
            <span className="category-icon"><Icon size={18} aria-hidden="true" /></span>
            <span><strong>{title}</strong><span className="expense-meta">{caption}</span></span>
          </button>
        ))}
      </section>
      {workspace}
      <section className="ledger-section" aria-labelledby="todays-entries">
        <div className="section-heading">
          <h2 id="todays-entries">Today's Entries</h2>
          <button className="text-button" type="button" onClick={() => onNavigate('Daily', today)}>View all</button>
        </div>
        {entries.length ? <ExpenseList expenses={entries} onSelect={onSelect} compact /> : <EmptyState onAdd={onAdd} />}
      </section>
    </>
  )
}
