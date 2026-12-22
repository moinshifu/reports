import { CalendarCheck, ChevronLeft, ChevronRight, House, LockKeyhole, Plus, Settings, UserRound, Wallet } from 'lucide-react'
import { dayCaption, formatDay, formatMonth } from '../ledger.js'

const periods = ['Home', 'Daily', 'Monthly', 'Yearly']
const units = { Daily: 'day', Monthly: 'month', Yearly: 'year' }
const currentLabels = { Daily: 'Today', Monthly: 'This month', Yearly: 'This year' }

export function AppHeader({ view, onNavigate, onAdd, onLock, profileName }) {
  return (
    <>
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon"><Wallet size={18} aria-hidden="true" /></span>
          <div>
            <div className="brand-name">TallyLedger</div>
            <div className="brand-workspace">{profileName || 'Northwood Studio'}</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="icon-button" type="button" aria-label="Lock ledger" onClick={onLock}>
            <LockKeyhole size={18} aria-hidden="true" />
          </button>
          <button className="icon-button quick-add" type="button" aria-label="Quick add expense" onClick={onAdd}>
            <Plus size={21} aria-hidden="true" />
          </button>
        </div>
      </header>
      <nav className="period-nav" aria-label="Expense views">
        {periods.map((period) => (
          <button key={period} type="button" aria-current={period === view ? 'page' : undefined}
            onClick={() => onNavigate(period)}>
            {period}
          </button>
        ))}
      </nav>
    </>
  )
}

export function BottomNav({ view, onNavigate }) {
  const active = view === 'profile' ? 'profile'
    : ['settings', 'backup', 'security', 'home-display'].includes(view) ? 'settings' : 'Home'
  const links = [
    { page: 'Home', title: 'Home', Icon: House },
    { page: 'profile', title: 'My Profile', Icon: UserRound },
    { page: 'settings', title: 'Settings', Icon: Settings },
  ]

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {links.map(({ page, title, Icon }) => (
        <a key={page} href={page === 'Home' ? '#home' : '#' + page}
          aria-current={page === active ? (page === view ? 'page' : 'location') : undefined}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            onNavigate(page)
          }}>
          <span><Icon size={20} aria-hidden="true" /></span>
          {title}
        </a>
      ))}
    </nav>
  )
}

export function DateStepper({ view, date, today, onStep, onCurrent }) {
  const label = { Daily: () => formatDay(date), Monthly: () => formatMonth(date), Yearly: () => date.slice(0, 4) }
  const relativeDay = view === 'Daily' && date !== today && dayCaption(date, today)

  return (
    <div className="date-stepper">
      <button className="icon-button" type="button" aria-label={'Previous ' + units[view]} onClick={() => onStep(-1)}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <div className="date-label">
        <div aria-live="polite">
          <h1>{label[view]()}</h1>
          {relativeDay && <span className="relative-day">{relativeDay}</span>}
        </div>
        <button className="current-period" type="button" onClick={onCurrent}>
          <CalendarCheck size={15} aria-hidden="true" /> {currentLabels[view]}
        </button>
      </div>
      <button className="icon-button" type="button" aria-label={'Next ' + units[view]} onClick={() => onStep(1)}>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </div>
  )
}

export function AddButton({ onClick }) {
  return (
    <div className="floating-actions">
      <button className="primary-button floating-add" type="button" onClick={onClick}>
        <Plus size={20} aria-hidden="true" /> Add expense
      </button>
    </div>
  )
}
