import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { CalendarDays, Gift, Plus, Users } from 'lucide-react'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'
import type { Exchange } from '../services/exchangeStore'

function formatEventDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`)
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function MyEvents() {
  const { profile, exchanges } = useAppData()
  const created = profile ? exchanges.filter((exchange) => exchange.organizerId === profile.id) : []
  const joined = profile
    ? exchanges.filter((exchange) => exchange.organizerId !== profile.id
      && exchange.participants.some((participant) => participant.id === profile.id))
    : []

  return (
    <PageMotion>
      <div className="work-page">
        <p className="eyebrow"><span className="eyebrow-line" /> YOUR EXCHANGES</p>
        <div className="work-page-heading">
          <h1>My <span>exchanges.</span></h1>
          <p>Keep the exchanges you host and join in their own place.</p>
        </div>
        <EventSection
          title="My Created Exchanges"
          events={created}
          emptyMessage="You haven’t created an exchange yet."
          action={<NavLink to="/events/new" className="button button-primary"><Plus size={16} /> Create an exchange</NavLink>}
        />
        <EventSection
          title="My Joined Exchanges"
          events={joined}
          emptyMessage="You haven’t joined an exchange yet."
          action={<NavLink to="/join" className="button button-outline"><Users size={15} /> Join with a code</NavLink>}
        />
      </div>
    </PageMotion>
  )
}

function EventSection({ title, events, emptyMessage, action }: {
  title: string
  events: Exchange[]
  emptyMessage: string
  action: ReactNode
}) {
  return (
    <section className="overview-section" aria-label={title}>
      <div className="section-heading"><div><h2>{title}</h2></div></div>
      {events.length ? (
        <div className="exchange-list exchange-list--page">
          {events.map((exchange) => (
            <NavLink to={`/events/${exchange.id}`} className="exchange-row" key={exchange.id}>
              <span className="exchange-row-icon"><Gift size={18} /></span>
              <span className="exchange-row-main">
                <strong>{exchange.name}</strong>
                <span>{exchange.city} · {exchange.participants.length} participants</span>
              </span>
              <span className="exchange-row-meta"><CalendarDays size={14} />{formatEventDate(exchange.date)}</span>
              <span className={`event-status event-status--${exchange.assignments ? 'assigned' : exchange.registrationOpen ? 'open' : 'closed'}`}>
                {exchange.assignments ? 'Assigned' : exchange.registrationOpen ? 'Registration open' : 'Registration closed'}
              </span>
            </NavLink>
          ))}
        </div>
      ) : (
        <section className="integration-empty">
          <CalendarDays className="integration-empty-icon" size={23} aria-hidden="true" />
          <div className="integration-empty-copy"><h3>{emptyMessage}</h3></div>
          <div className="integration-empty-actions">{action}</div>
        </section>
      )}
    </section>
  )
}
