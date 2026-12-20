import {
  ArrowRight,
  CalendarDays,
  Check,
  Gift,
  Heart,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'

type DashboardProps = {
  onCreate?: () => void
  onJoin?: () => void
  preview?: boolean
}

function formatShortDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`)
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function Dashboard({ onCreate, onJoin, preview = false }: DashboardProps) {
  const { profile, exchanges } = useAppData()
  const createdExchanges = profile ? exchanges.filter((exchange) => exchange.organizerId === profile.id) : []
  const joinedExchanges = profile
    ? exchanges.filter((exchange) => exchange.organizerId !== profile.id
      && exchange.participants.some((participant) => participant.id === profile.id))
    : []
  const myExchanges = [...createdExchanges, ...joinedExchanges]
  const assignmentCount = myExchanges.filter((exchange) => Boolean(exchange.assignments)).length
  const renderExchangeRows = (items: typeof exchanges) => (
    <div className="exchange-list">
      {items.slice(0, 3).map((exchange) => {
        const status = exchange.assignments ? 'Assigned' : exchange.registrationOpen ? 'Open' : 'Closed'
        return (
          <NavLink to={`/events/${exchange.id}`} className="exchange-row" key={exchange.id}>
            <span className="exchange-row-icon"><Gift size={18} /></span>
            <span className="exchange-row-main">
              <strong>{exchange.name}</strong>
              <span>{exchange.participants.length} participants</span>
            </span>
            <span className="exchange-row-meta"><CalendarDays size={14} />{formatShortDate(exchange.date)}</span>
            <span className={`event-status event-status--${status.toLowerCase()}`}>{exchange.participants.find((participant) => participant.id === profile?.id)?.revealedAt ? <Check size={12} /> : null}{status}</span>
            <ArrowRight className="exchange-row-arrow" size={16} />
          </NavLink>
        )
      })}
    </div>
  )

  return (
    <PageMotion>
      <section className="welcome-row">
        <div>
          <p className="eyebrow"><span className="eyebrow-line" /> A MAGICAL CHRISTMAS GIFT EXCHANGE</p>
          <h1><span>SECRET SANTA</span><br />Make the season closer.</h1>
          <p className="dashboard-welcome">Welcome, {profile?.name}! 🎄</p>
          {profile?.email && <p className="dashboard-account-meta">Authenticated as {profile.email}</p>}
          <p className="welcome-copy">Bring your people together for a gift exchange that feels thoughtful from the very first invite.</p>
          <div className="welcome-actions">
            <button type="button" className="button button-primary" onClick={onCreate} disabled={preview} title={preview ? 'Unavailable in this preview' : undefined}><Plus size={17} /> Create an exchange <ArrowRight size={16} /></button>
            <button type="button" className="button button-subtle" onClick={onJoin} disabled={preview} title={preview ? 'Unavailable in this preview' : undefined}>I have an invite code <ArrowRight size={15} /></button>
          </div>
        </div>
        <GiftArtwork />
      </section>

      <section className="overview-section" aria-labelledby="created-title">
        <div className="section-heading">
          <div>
            <p className="section-kicker">YOUR SPACE</p>
            <h2 id="created-title">My Created Exchanges</h2>
          </div>
          {createdExchanges.length > 0 && <NavLink to="/events" className="text-button">See all <ArrowRight size={15} /></NavLink>}
        </div>
        {createdExchanges.length ? renderExchangeRows(createdExchanges) : (
          <div className="empty-events">
            <Gift className="empty-icon" size={22} strokeWidth={1.7} aria-hidden="true" />
            <div className="empty-copy"><p>No exchanges created yet.</p><span>Start an exchange and invite your people.</span></div>
            <button type="button" className="text-button" onClick={onCreate} disabled={preview} title={preview ? 'Unavailable in this preview' : undefined}>Create an exchange <ArrowRight size={15} /></button>
          </div>
        )}
      </section>

      <section className="overview-section" aria-labelledby="joined-title">
        <div className="section-heading">
          <div>
            <p className="section-kicker">INVITATIONS</p>
            <h2 id="joined-title">My Joined Exchanges</h2>
          </div>
          {joinedExchanges.length > 0 && <NavLink to="/events" className="text-button">See all <ArrowRight size={15} /></NavLink>}
        </div>
        {joinedExchanges.length ? renderExchangeRows(joinedExchanges) : (
          <div className="empty-events">
            <Gift className="empty-icon" size={22} strokeWidth={1.7} aria-hidden="true" />
            <div className="empty-copy"><p>No joined exchanges yet.</p><span>Join an exchange with your host’s invitation code.</span></div>
            <button type="button" className="text-button" onClick={onJoin} disabled={preview} title={preview ? 'Unavailable in this preview' : undefined}>Join with a code <ArrowRight size={15} /></button>
          </div>
        )}
      </section>

      <section className="dashboard-stats" aria-label="Exchange summary">
        <div><span className="stat-icon"><Users size={16} /></span><span><strong>{myExchanges.reduce((total, exchange) => total + exchange.participants.length, 0)}</strong><small>People in my exchanges</small></span></div>
        <div><span className="stat-icon"><Gift size={16} /></span><span><strong>{createdExchanges.length}</strong><small>Exchanges I created</small></span></div>
        <div><span className="stat-icon"><Check size={16} /></span><span><strong>{assignmentCount}</strong><small>My draws are ready</small></span></div>
      </section>

      <section className="lower-grid" aria-label="How a Secret Santa exchange works">
        <div className="how-card">
          <div className="section-heading section-heading--compact">
            <div><p className="section-kicker">THE GOOD PART</p><h2>Three steps to thoughtful</h2></div>
          </div>
          <div className="steps-row">
            <div className="how-step"><span className="step-number">01</span><div><h3>Gather your people</h3><p>Set the date and budget.</p></div></div>
            
            <div className="how-step"><span className="step-number">02</span><div><h3>Make the draw</h3><p>Everyone gets a match.</p></div></div>
  
            <div className="how-step"><span className="step-number">03</span><div><h3>Enjoy the surprise</h3><p>Keep the magic secret.</p></div></div>
          </div>
        </div>
        <div className="aside-card">
          <Heart className="aside-icon" size={19} aria-hidden="true" />
          <p className="section-kicker">MADE FOR THE MOMENT</p>
          <h3>More joy.<br />Less group-chat chaos.</h3>
          <p className="aside-copy">One lovely place for the details, so you can focus on the people.</p>
        </div>
      </section>
    </PageMotion>
  )
}

function GiftArtwork() {
  return (
    <div className="gift-art" aria-label="Illustration of a wrapped gift" role="img">
      <div className="art-glow" />
      <div className="art-orbit orbit-one" />
      <div className="art-orbit orbit-two" />
      <Sparkles className="art-star star-one" size={16} aria-hidden="true" />
      <Sparkles className="art-star star-two" size={20} aria-hidden="true" />
      <span className="art-star star-three" aria-hidden="true" />
      <div className="gift-box">
        <span className="gift-opening-glow" aria-hidden="true" />
        <span className="gift-opening-sparkle sparkle-one" aria-hidden="true"><Sparkles size={17} /></span>
        <span className="gift-opening-sparkle sparkle-two" aria-hidden="true"><Sparkles size={13} /></span>
        <div className="gift-lid"><span className="gift-bow bow-left" /><span className="gift-bow bow-right" /><span className="gift-bow-knot" /></div>
        <span className="gift-reveal" aria-hidden="true">
          <span className="gift-reveal-bow" />
          <span className="gift-reveal-box" />
        </span>
        <span className="gift-surprise-word" aria-hidden="true">SURPRISE!</span>
        <div className="gift-body"><span className="gift-ribbon" /></div>
        <span className="gift-tag"><Sparkles size={14} /></span>
      </div>
      <div className="art-caption"><span className="caption-line" /> THE BEST THINGS ARE SHARED</div>
    </div>
  )
}
