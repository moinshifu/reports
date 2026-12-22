export const categories = {
  'Petrol/CNG': '#b45309',
  Grocery: '#15803d',
  Electricity: '#a16207',
  'School/Tuition Fee': '#7e22ce',
  Family: '#be185d',
  Supplies: '#1d4ed8',
  Tools: '#475569',
  Meals: '#c2410c',
  Shipping: '#0369a1',
  Utilities: '#0f766e',
  Travel: '#7c3aed',
  Other: '#9a3412',
}

export const methods = ['Studio Card', 'Petty Cash', 'Bank', 'Other']
export const storageKey = 'tallyledger.expenses.v1'
export const budgetKey = 'tallyledger.monthly-cap'
export const homeSectionLabels = {
  emis: 'EMIs',
  loans: 'Loans',
  accounts: 'Accounts',
  cards: 'Credit cards',
  snapshots: 'Period Snapshots',
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const dayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
})
const shortDayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })

const pad = (value) => String(value).padStart(2, '0')
const parseDate = (value) => new Date(value + 'T12:00:00')
export const formatMoney = (paise) => currency.format(paise / 100)
export const formatDay = (date) => dayFormat.format(parseDate(date))
export const formatShortDay = (date) => shortDayFormat.format(parseDate(date))
export const formatMonth = (date) => monthFormat.format(parseDate(date))
export const expenseCount = (count) => count + (count === 1 ? ' expense' : ' expenses')

export function parseAmount(input) {
  const value = input.trim()
  if (!/^(?:\d{1,7}(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) return 0
  return Math.round(Number(value.replace(',', '.')) * 100)
}

export function loadMonthlyCap() {
  try {
    const cap = Number(localStorage.getItem(budgetKey))
    if (Number.isSafeInteger(cap) && cap > 0) return cap
  } catch {
    // Use the reference cap when browser storage is unavailable.
  }
  return 450000
}

export function expensesCsv(expenses) {
  function cell(value) {
    const text = String(value ?? '')
    const safe = /^[\t\r\n]|^\s*[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }

  const rows = expenses.map(({ date, time, merchant, category, method, amount, note }) =>
    [date, time, merchant, category, method, (amount / 100).toFixed(2), note].map(cell).join(','),
  )
  return ['Date,Time,Merchant,Category,Payment method,Amount (INR),Note', ...rows].join('\r\n')
}

export function dateKey(date = new Date()) {
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

export function currentTime() {
  const now = new Date()
  return pad(now.getHours()) + ':' + pad(now.getMinutes())
}

export function formatTime(time) {
  const [hour, minute] = time.split(':')
  return pad(Number(hour) % 12 || 12) + ':' + minute + (Number(hour) >= 12 ? ' PM' : ' AM')
}

export function stepDate(value, period, offset) {
  const date = parseDate(value)
  if (period === 'Daily') date.setDate(date.getDate() + offset)
  if (period === 'Monthly') date.setMonth(date.getMonth() + offset, 1)
  if (period === 'Yearly') date.setFullYear(date.getFullYear() + offset, 0, 1)
  return date.getFullYear() >= 1 && date.getFullYear() <= 9999 ? dateKey(date) : value
}

export function dayCaption(date, today) {
  if (date === today) return 'Today'
  if (date === stepDate(today, 'Daily', -1)) return 'Yesterday'
  if (date === stepDate(today, 'Daily', 1)) return 'Tomorrow'
  if (date === stepDate(today, 'Daily', -2)) return '2 days ago'
  return ''
}

export function inPeriod(expenses, date, period) {
  const prefix = date.slice(0, { Daily: 10, Monthly: 7, Yearly: 4 }[period])
  return expenses.filter((expense) => expense.date.startsWith(prefix))
}

export function summarize(expenses) {
  let total = 0
  const totals = new Map()
  for (const { amount, category } of expenses) {
    total += amount
    totals.set(category, (totals.get(category) ?? 0) + amount)
  }
  const breakdown = [...totals].sort((a, b) => b[1] - a[1])
  return { total, breakdown, average: expenses.length ? Math.round(total / expenses.length) : 0 }
}

export function groupByPeriod(expenses, period) {
  const groups = new Map()
  for (const expense of expenses) {
    const key = period === 'Yearly' ? expense.date.slice(0, 7) + '-01' : expense.date
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(expense)
  }
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a))
}

function sampleExpenses(today) {
  const yesterday = stepDate(today, 'Daily', -1)
  const earlier = stepDate(today, 'Daily', -2)
  return [
    [today, 'Paper & Ink Co.', 'Supplies', '09:42', 'Studio Card', 6400],
    [today, 'Metro Courier', 'Shipping', '11:15', 'Petty Cash', 2850],
    [today, 'Roast & Co. Espresso', 'Meals', '13:08', 'Studio Card', 3400],
    [today, 'City Hardware', 'Tools', '15:30', 'Studio Card', 5800],
    [yesterday, 'Apex Cloud Hosting', 'Utilities', '08:00', 'Bank', 7900],
    [earlier, 'Greenleaf Florist', 'Supplies', '10:20', 'Studio Card', 4500],
    [earlier, 'Corner Bakery', 'Meals', '14:15', 'Petty Cash', 1875],
  ].map(([date, merchant, category, time, method, amount], index) => ({
    id: 'sample-' + index, date, merchant, category, time, method, amount, note: '',
  }))
}

function legacyExpenses(today) {
  const previous = JSON.parse(localStorage.getItem('tallyledger_new_expenses') ?? '[]')
  if (!Array.isArray(previous)) return []
  return previous.flatMap((item, index) => {
    if (typeof item?.merchant !== 'string' || typeof item.amount !== 'number' ||
        !Number.isFinite(item.amount) || item.amount <= 0) return []
    const time = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(item.time)
    const value = time && pad((Number(time[1]) % 12) + (time[3].toUpperCase() === 'PM' ? 12 : 0)) + ':' + time[2]
    return [{
      id: 'legacy-' + index, date: today, merchant: item.merchant,
      category: typeof item.category === 'string' ? item.category : 'Other',
      method: typeof item.method === 'string' ? item.method : 'Other',
      time: value || '12:00', amount: Math.round(item.amount * 100), note: '',
    }]
  })
}

export function loadExpenses(today) {
  const samples = sampleExpenses(today)
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved)) return saved
    return [...legacyExpenses(today), ...samples]
  } catch {
    return samples
  }
}
