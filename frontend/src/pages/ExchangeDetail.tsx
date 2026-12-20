import { useEffect, useState, type FormEvent } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, Clipboard, Gift, Heart, MapPin, Pencil, Share2,
  Sparkles, Trash2, Users, X,
} from 'lucide-react'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'
import {
  newId, type Exchange, type Participant, type WishlistItem,
} from '../services/exchangeStore'

const currencies = ['INR', 'USD', 'EUR', 'GBP'] as const

type ConfirmState = {
  title: string
  description: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
} | null

function displayDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`)
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
}

function money(amount: number, currency: Exchange['currency']) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
}

function formatItemPrice(price: string, currency: Exchange['currency']) {
  const trimmed = price.trim()
  if (!trimmed) return ''
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) && parsed >= 0 ? money(parsed, currency) : trimmed
}

function isValidHttpUrl(value: string) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value)
  const field = document.createElement('textarea')
  field.value = value
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.appendChild(field)
  field.select()
  const copied = document.execCommand('copy')
  field.remove()
  if (!copied) throw new Error('Clipboard access is unavailable in this browser.')
}

export default function ExchangeDetail() {
  const { eventId = '' } = useParams()
  const navigate = useNavigate()
  const { profile, exchanges, updateExchange, deleteExchange, removeParticipant: removeRemoteParticipant, leaveExchange: leaveRemoteExchange, startDraw: startRemoteDraw, getAssignment, revealAssignment } = useAppData()
  const exchange = exchanges.find((item) => item.id === eventId)
  const participant = exchange?.participants.find((item) => item.id === profile?.id)
  const organizer = Boolean(exchange && profile && exchange.organizerId === profile.id)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [wishlistOpen, setWishlistOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null)
  const [itemValues, setItemValues] = useState({ name: '', url: '', price: '', description: '' })
  const [confirmState, setConfirmState] = useState<ConfirmState>(null)
  const [justRevealed, setJustRevealed] = useState(false)
  const [recipientData, setRecipientData] = useState<{
    exchangeId: string
    recipient: NonNullable<Awaited<ReturnType<typeof getAssignment>>['recipient']>
  } | null>(null)

  useEffect(() => {
    if (!confirmState) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmState(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmState])

  const drawReady = Boolean(exchange?.assignments)

  useEffect(() => {
    if (!participant?.revealedAt || !drawReady) return
    let active = true
    void getAssignment(eventId).then((result) => {
      if (active && result.recipient) setRecipientData({ exchangeId: eventId, recipient: result.recipient })
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Your recipient could not be loaded.')
    })
    return () => { active = false }
  }, [drawReady, eventId, getAssignment, participant?.revealedAt])

  const visibleRecipientData = recipientData?.exchangeId === eventId && participant?.revealedAt && drawReady
    ? recipientData.recipient
    : null

  if (!exchange) {
    return (
      <PageMotion>
        <div className="work-page">
          <h1>Exchange not found.</h1>
          <p>This exchange may have been removed or is not available to your account.</p>
          <NavLink className="button button-primary" to="/dashboard">Back to overview</NavLink>
        </div>
      </PageMotion>
    )
  }
  if (!profile || !participant) {
    return (
      <PageMotion>
        <div className="work-page">
          <h1>This exchange isn’t available to your account.</h1>
          <p>Join with an invitation from the exchange creator to view its details.</p>
          <div className="welcome-actions">
            <NavLink className="button button-primary" to={`/join?code=${exchange.code}`}>Join this exchange <ArrowRight size={15} /></NavLink>
            <NavLink className="button button-subtle" to="/dashboard">Back to overview</NavLink>
          </div>
        </div>
      </PageMotion>
    )
  }

  const changeExchange = async (update: (current: Exchange) => Exchange) => {
    setError('')
    setMessage('')
    try {
      await updateExchange(exchange.id, update)
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This exchange could not be updated.')
      return false
    }
  }

  const changeParticipant = async (update: (person: Participant) => Participant) => {
    return changeExchange((current) => ({
      ...current,
      participants: current.participants.map((person) => person.id === participant.id ? update(person) : person),
    }))
  }

  const invitationUrl = `${window.location.origin}/join?code=${encodeURIComponent(exchange.code)}`

  const doCopy = async (label: string, value: string) => {
    try {
      await copyText(value)
      setMessage(`${label} copied.`)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Copy failed.')
    }
  }

  const shareInvite = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: exchange.name, text: `Join my Secret Santa exchange with code ${exchange.code}`, url: invitationUrl })
      } else {
        await copyText(invitationUrl)
      }
      setMessage(typeof navigator.share === 'function' ? 'Invitation ready to share.' : 'Invitation link copied.')
      setError('')
    } catch (reason) {
      if (reason instanceof Error && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : 'The invitation could not be shared.')
    }
  }

  const confirmDeleteExchange = () => {
    setConfirmState({
      title: `Delete “${exchange.name}”?`,
      description: 'This permanently deletes the exchange, participant list, wishlists, and draw assignments.',
      confirmLabel: 'Delete exchange',
      danger: true,
      onConfirm: async () => {
        setConfirmState(null)
        try {
          await deleteExchange(exchange.id)
          navigate('/events', { replace: true })
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'The exchange could not be deleted.')
        }
      },
    })
  }

  const removeParticipant = (person: Participant) => {
    setConfirmState({
      title: `Remove ${person.name}?`,
      description: exchange.assignments
        ? `Remove ${person.name} and safely rematch the exchange. Anyone who already revealed a match will keep it; the removal will be blocked if that match cannot be preserved.`
        : `${person.name} will be removed from this exchange and can rejoin before registration closes.`,
      confirmLabel: 'Remove participant',
      danger: true,
      onConfirm: async () => {
        setConfirmState(null)
        setError('')
        try {
          await removeRemoteParticipant(exchange.id, person.id)
          setMessage(`${person.name} was removed.`)
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'The participant could not be removed.')
        }
      },
    })
  }

  const leaveExchange = () => {
    setConfirmState({
      title: 'Leave this exchange?',
      description: 'You can rejoin with the invitation code while registration remains open.',
      confirmLabel: 'Leave exchange',
      danger: true,
      onConfirm: async () => {
        setConfirmState(null)
        try {
          await leaveRemoteExchange(exchange.id)
          navigate('/events')
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'You could not leave this exchange.')
        }
      },
    })
  }

  const toggleRegistration = () => {
    const nextOpen = !exchange.registrationOpen
    setConfirmState({
      title: nextOpen ? 'Reopen registration?' : 'Close registration?',
      description: nextOpen
        ? 'Invited participants will be able to join again.'
        : 'New participants will no longer be able to join, allowing you to run the draw.',
      confirmLabel: nextOpen ? 'Reopen registration' : 'Close registration',
      onConfirm: async () => {
        setConfirmState(null)
        if (!await changeExchange((current) => ({ ...current, registrationOpen: nextOpen }))) return
        setMessage(nextOpen ? 'Registration is open.' : 'Registration is closed.')
      },
    })
  }

  const startDraw = () => {
    if (exchange.assignments) return setError('The draw has already been completed and cannot be repeated.')
    if (exchange.registrationOpen) return setError('Close registration before starting the draw.')
    if (exchange.participants.length < 2) return setError('At least two participants are required to make a Secret Santa draw.')
    setConfirmState({
      title: 'Run Secret Santa draw?',
      description: `Assign matches for ${exchange.participants.length} participants? Each person will only see their own recipient, and the draw cannot be repeated.`,
      confirmLabel: 'Start draw',
      onConfirm: async () => {
        setConfirmState(null)
        setError('')
        setMessage('')
        try {
          await startRemoteDraw(exchange.id)
          setEditing(false)
          setMessage('The Secret Santa draw is ready. Each participant can reveal only their own recipient.')
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'The draw could not be completed.')
        }
      },
    })
  }

  const revealMyRecipient = async () => {
    setError('')
    try {
      const result = await revealAssignment(exchange.id)
      if (!result.recipient) throw new Error('Your assignment is not available. Contact the organizer.')
      setRecipientData({ exchangeId: eventId, recipient: result.recipient })
      setJustRevealed(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your recipient could not be revealed.')
    }
  }

  const saveEventEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const city = String(form.get('city') ?? '').trim()
    const budgetMin = Number(form.get('budgetMin'))
    const budgetMax = Number(form.get('budgetMax'))
    const date = String(form.get('date') ?? '')
    const deadline = String(form.get('deadline') ?? '')
    const participantLimit = Number(form.get('participantLimit'))
    const currency = String(form.get('currency')) as Exchange['currency']
    if (name.length < 3 || !city || !Number.isFinite(budgetMin) || !Number.isFinite(budgetMax) || budgetMin <= 0 || budgetMax < budgetMin) {
      return setError('Check the exchange name, location, and budget range.')
    }
    if (!date || !deadline || Number.isNaN(Date.parse(date)) || Number.isNaN(Date.parse(deadline)) || deadline > date) {
      return setError('The delivery deadline must be on or before the exchange date.')
    }
    if (!Number.isInteger(participantLimit) || participantLimit < Math.max(exchange.participants.length, 2) || participantLimit > 30) {
      return setError('Participant limit must be between 2 and 30, and no lower than the current participant count.')
    }
    if (!currencies.includes(currency)) return setError('Choose a supported currency.')
    if (!await changeExchange((current) => ({
      ...current,
      name, city, budgetMin, budgetMax, date, deadline, currency,
      description: String(form.get('description') ?? '').trim(),
      participantLimit,
    }))) return
    setEditing(false)
    setMessage('Exchange details updated.')
  }

  const submitWishlistItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = itemValues.name.trim()
    const url = itemValues.url.trim()
    const price = itemValues.price.trim()
    const description = itemValues.description.trim()
    if (!name) return setError('Add a gift idea name.')
    if (url && !isValidHttpUrl(url)) return setError('Product links must be valid URLs starting with http:// or https://.')
    const item: WishlistItem = { name, url, price, description, id: editingItem?.id ?? newId() }
    if (!await changeParticipant((person) => ({
      ...person,
      wishlist: editingItem
        ? person.wishlist.map((existing) => existing.id === item.id ? item : existing)
        : [...person.wishlist, item],
    }))) return
    setWishlistOpen(false)
    setEditingItem(null)
    setItemValues({ name: '', url: '', price: '', description: '' })
    setMessage(editingItem ? 'Wishlist item updated.' : 'Wishlist item added.')
  }

  const editItem = (item: WishlistItem) => {
    setEditingItem(item)
    setItemValues({ name: item.name, url: item.url, price: item.price, description: item.description })
    setWishlistOpen(true)
  }

  const deleteItem = (item: WishlistItem) => {
    setConfirmState({
      title: `Remove “${item.name}”?`,
      description: 'This item will be removed from your wishlist.',
      confirmLabel: 'Remove item',
      danger: true,
      onConfirm: async () => {
        setConfirmState(null)
        if (!await changeParticipant((person) => ({ ...person, wishlist: person.wishlist.filter((existing) => existing.id !== item.id) }))) return
        if (editingItem?.id === item.id) {
          setEditingItem(null)
          setWishlistOpen(false)
          setItemValues({ name: '', url: '', price: '', description: '' })
        }
        setMessage('Wishlist item removed.')
      },
    })
  }

  const savePreferences = async (values: {
    city: string
    preferences: string
    note: string
    exclusions: string[]
  }) => {
    const validParticipantIds = new Set(exchange.participants.map((person) => person.id))
    const sanitizedExclusions = exchange.assignments
      ? participant.exclusions
      : values.exclusions.filter((id) => id !== participant.id && validParticipantIds.has(id))

    if (!await changeParticipant((person) => ({
      ...person,
      city: values.city.trim(),
      preferences: values.preferences.trim(),
      note: values.note.trim(),
      exclusions: sanitizedExclusions,
    }))) return
    setMessage('Your gift preferences and city were saved.')
  }

  const recipientItems = exchange.assignments && visibleRecipientData ? visibleRecipientData.wishlist : []
  const otherParticipants = exchange.participants.filter((person) => person.id !== participant.id)

  return (
    <PageMotion>
      <div className="work-page exchange-detail">
        <NavLink to="/events" className="back-link"><ArrowLeft size={15} /> My exchanges</NavLink>
        <div className="exchange-detail-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> {organizer ? 'YOU’RE HOSTING' : 'YOUR EXCHANGE'}</p>
            <h1>{exchange.name}</h1>
            <p>{exchange.description || 'A little holiday magic, shared with your favorite people.'}</p>
          </div>
          {organizer && (
            <div className="exchange-heading-actions">
              {!exchange.assignments && (
                <button type="button" className="button button-outline" onClick={() => setEditing((current) => !current)}>
                  <Pencil size={15} /> {editing ? 'Cancel edit' : 'Edit details'}
                </button>
              )}
              <button type="button" className="button button-danger-outline" onClick={confirmDeleteExchange}>
                <Trash2 size={15} /> Delete exchange
              </button>
            </div>
          )}
        </div>

        <section className="exchange-facts" aria-label="Exchange details">
          <div><CalendarDays size={17} /><span><small>EXCHANGE DATE</small><strong>{displayDate(exchange.date)}</strong></span></div>
          <div><CalendarDays size={17} /><span><small>GIFT DEADLINE</small><strong>{displayDate(exchange.deadline)}</strong></span></div>
          <div><Gift size={17} /><span><small>GIFT BUDGET</small><strong>{money(exchange.budgetMin, exchange.currency)} – {money(exchange.budgetMax, exchange.currency)}</strong></span></div>
          <div><MapPin size={17} /><span><small>LOCATION</small><strong>{exchange.city}</strong></span></div>
          <div><Users size={17} /><span><small>PARTICIPANTS</small><strong>{exchange.participants.length} / {exchange.participantLimit}</strong></span></div>
        </section>

        {message && <p className="form-success" role="status"><Check size={15} />{message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}

        {editing && organizer && !exchange.assignments && (
          <form className="detail-panel event-edit-form" onSubmit={saveEventEdit} noValidate>
            <div className="form-section-title"><h2>Edit exchange details</h2></div>
            <div className="field-row">
              <label className="field"><span>Exchange name</span><input name="name" required minLength={3} maxLength={80} defaultValue={exchange.name} /></label>
              <label className="field"><span>City / location</span><input name="city" required maxLength={100} defaultValue={exchange.city} /></label>
            </div>
            <div className="field-row">
              <label className="field"><span>Budget minimum</span><input name="budgetMin" type="number" min="1" step="0.01" required defaultValue={exchange.budgetMin} /></label>
              <label className="field"><span>Budget maximum</span><input name="budgetMax" type="number" min="1" step="0.01" required defaultValue={exchange.budgetMax} /></label>
              <label className="field"><span>Currency</span><select name="currency" defaultValue={exchange.currency}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
            </div>
            <div className="field-row">
              <label className="field"><span>Exchange date</span><input name="date" type="date" required defaultValue={exchange.date} /></label>
              <label className="field"><span>Delivery deadline</span><input name="deadline" type="date" required defaultValue={exchange.deadline} /></label>
              <label className="field"><span>Participant limit</span><input name="participantLimit" type="number" min={Math.max(exchange.participants.length, 2)} max="30" required defaultValue={exchange.participantLimit} /></label>
            </div>
            <label className="field"><span>Description</span><textarea name="description" rows={3} maxLength={500} defaultValue={exchange.description} /></label>
            <button type="submit" className="button button-primary">Save details <Check size={15} /></button>
          </form>
        )}

        <div className="exchange-content-grid">
          <section className="detail-panel participant-panel">
            <div className="panel-heading">
              <div><p className="section-kicker">THE GUEST LIST</p><h2>Participants <span className="count-pill">{exchange.participants.length}</span></h2></div>
              {organizer && !exchange.assignments && (
                <button type="button" className="text-button" onClick={toggleRegistration}>
                  {exchange.registrationOpen ? 'Close registration' : 'Reopen registration'} <X size={14} />
                </button>
              )}
            </div>
            <div className="registration-banner">
              <span className={`event-status event-status--${exchange.assignments ? 'assigned' : exchange.registrationOpen ? 'open' : 'closed'}`}>
                {exchange.assignments ? 'Draw complete' : exchange.registrationOpen ? 'Registration open' : 'Registration closed'}
              </span>
              <span>{exchange.registrationOpen ? `Closes when the host is ready · ${Math.max(0, exchange.participantLimit - exchange.participants.length)} spaces left` : 'New participants can no longer join.'}</span>
            </div>
            <div className="participant-list">
              {exchange.participants.map((person) => (
                <div className="participant-row" key={person.id}>
                  <span className="participant-avatar">{person.name.slice(0, 1).toUpperCase()}</span>
                  <span className="participant-info">
                    <strong>
                      {person.name}
                      {person.id === profile.id ? ' (you)' : ''}
                      {person.id === exchange.organizerId && <span className="host-badge">Host</span>}
                    </strong>
                    <small><MapPin size={12} />{[person.city, person.country].filter(Boolean).join(', ') || 'City not set'}</small>
                  </span>
                  {organizer && (
                    <span className="participant-wishlist-status">
                      {person.wishlistCount ?? person.wishlist.length} wishlist {(person.wishlistCount ?? person.wishlist.length) === 1 ? 'idea' : 'ideas'}
                    </span>
                  )}
                  {organizer && person.id !== exchange.organizerId && (
                    <button type="button" className="icon-button danger-icon" aria-label={`Remove ${person.name}`} onClick={() => removeParticipant(person)}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {organizer && (
              <div className="invitation-tools">
                <div><small>INVITATION CODE</small><strong>{exchange.code}</strong></div>
                <button type="button" className="button button-outline" onClick={() => void doCopy('Invitation code', exchange.code)}><Clipboard size={15} /> Copy code</button>
                <button type="button" className="button button-outline" onClick={() => void doCopy('Invitation link', invitationUrl)}><Clipboard size={15} /> Copy link</button>
                <button type="button" className="button button-outline" onClick={() => void shareInvite()}><Share2 size={15} /> Share invite</button>
              </div>
            )}
            {!organizer && exchange.registrationOpen && !exchange.assignments && (
              <button type="button" className="text-button leave-button" onClick={leaveExchange}>Leave this exchange</button>
            )}
          </section>

          <section className="detail-panel draw-panel">
            <p className="section-kicker">THE SECRET DRAW</p>
            <h2>{exchange.assignments ? 'Your surprise is ready.' : 'A little mystery awaits.'}</h2>
            {exchange.assignments ? (
              participant.revealedAt && visibleRecipientData ? (
                <div className={`revealed-recipient${justRevealed ? ' revealed-recipient--animate' : ''}`}>
                  <span className="reveal-gift reveal-gift--opened" aria-hidden="true">
                    <Gift size={25} />
                    <Sparkles className="reveal-sparkle reveal-sparkle--one" size={14} />
                    <Sparkles className="reveal-sparkle reveal-sparkle--two" size={12} />
                  </span>
                  <p>Your Secret Santa recipient</p>
                  <strong>{visibleRecipientData.name}</strong>
                  <span className="revealed-city"><MapPin size={13} />{[visibleRecipientData.city, visibleRecipientData.country].filter(Boolean).join(', ') || 'City not set'}</span>
                  <div className="revealed-summary">
                    <span><small>BUDGET</small><strong>{money(exchange.budgetMin, exchange.currency)} – {money(exchange.budgetMax, exchange.currency)}</strong></span>
                    <span><small>DEADLINE</small><strong>{displayDate(exchange.deadline)}</strong></span>
                  </div>
                  <NavLink to="/dashboard" className="text-button">Back to dashboard <ArrowRight size={14} /></NavLink>
                </div>
              ) : (
                <div className="reveal-closed">
                  <span className="reveal-gift reveal-gift--animated"><Gift size={26} /></span>
                  <p>Your match is tucked inside. Open it when you’re ready.</p>
                  <button type="button" className="button button-primary" onClick={revealMyRecipient}>Reveal my recipient <Sparkles size={15} /></button>
                </div>
              )
            ) : (
              <div className="draw-pending">
                <p>{organizer ? 'Close registration when your guest list is ready, then make the draw.' : 'The host will make the draw once registration is closed.'}</p>
                {organizer && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={exchange.registrationOpen || exchange.participants.length < 2}
                    onClick={startDraw}
                  >
                    Start Secret Santa draw <Sparkles size={15} />
                  </button>
                )}
                {exchange.registrationOpen && <span className="draw-hint">Registration must be closed before drawing.</span>}
                {!exchange.registrationOpen && exchange.participants.length < 2 && <span className="draw-hint">At least 2 participants are needed before drawing.</span>}
              </div>
            )}
            {exchange.assignments && participant.revealedAt && visibleRecipientData && (
              <div className="recipient-wishlist">
                <div className="panel-heading"><div><p className="section-kicker">A FEW GIFT IDEAS</p><h3>{visibleRecipientData.name}’s wishlist</h3></div><Heart size={17} /></div>
                {recipientItems.length ? (
                  <div className="wishlist-view-list">
                    {recipientItems.map((item) => <WishlistCard item={item} currency={exchange.currency} key={item.id} />)}
                  </div>
                ) : (
                  <p className="subtle-copy">
                    {visibleRecipientData.preferences || visibleRecipientData.note
                      ? 'No wishlist items added yet. Their preferences are shared below.'
                      : `${visibleRecipientData.name} hasn’t added any wishlist items yet.`}
                  </p>
                )}
                {visibleRecipientData.preferences && <div className="preference-note"><strong>Preferences, sizes & interests</strong><p>{visibleRecipientData.preferences}</p></div>}
                {visibleRecipientData.note && <div className="preference-note"><strong>A note for you</strong><p>{visibleRecipientData.note}</p></div>}
              </div>
            )}
          </section>
        </div>

        <section className="detail-panel wishlist-panel">
          <div className="panel-heading">
            <div><p className="section-kicker">YOUR GIFT IDEAS</p><h2>My wishlist</h2><p className="subtle-copy">Add ideas to help your Secret Santa choose a thoughtful gift.</p></div>
            <button
              type="button"
              className="button button-outline"
              onClick={() => {
                setEditingItem(null)
                setItemValues({ name: '', url: '', price: '', description: '' })
                setWishlistOpen((open) => !open)
              }}
            >
              {wishlistOpen ? <X size={15} /> : <Gift size={15} />}
              {wishlistOpen ? 'Cancel' : 'Add gift idea'}
            </button>
          </div>
          {wishlistOpen && (
            <form className="wishlist-item-form" onSubmit={submitWishlistItem} noValidate>
              <div className="field-row">
                <label className="field"><span>Gift idea</span><input required maxLength={100} value={itemValues.name} onChange={(event) => setItemValues((item) => ({ ...item, name: event.target.value }))} placeholder="A cozy wool blanket" /></label>
                <label className="field"><span>Product URL <span className="optional-label">Optional</span></span><input type="url" value={itemValues.url} onChange={(event) => setItemValues((item) => ({ ...item, url: event.target.value }))} placeholder="https://…" /></label>
                <label className="field"><span>Estimated price <span className="optional-label">Optional</span></span><input type="number" min="0" step="0.01" value={itemValues.price} onChange={(event) => setItemValues((item) => ({ ...item, price: event.target.value }))} placeholder="25" /></label>
              </div>
              <label className="field"><span>Description <span className="optional-label">Optional</span></span><textarea rows={2} maxLength={400} value={itemValues.description} onChange={(event) => setItemValues((item) => ({ ...item, description: event.target.value }))} placeholder="Color, size, or details that could help." /></label>
              <button className="button button-primary" type="submit">{editingItem ? 'Save changes' : 'Add to wishlist'} <ArrowRight size={15} /></button>
            </form>
          )}
          {participant.wishlist.length ? (
            <div className="wishlist-own-list">
              {participant.wishlist.map((item) => (
                <div className="wishlist-own-card" key={item.id}>
                  <WishlistCard item={item} currency={exchange.currency} />
                  <div className="wishlist-card-actions">
                    <button type="button" className="icon-button" aria-label={`Edit ${item.name}`} onClick={() => editItem(item)}><Pencil size={14} /></button>
                    <button type="button" className="icon-button danger-icon" aria-label={`Delete ${item.name}`} onClick={() => deleteItem(item)}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-wishlist"><Gift size={17} /> Your wishlist is empty. Add a few ideas to help your Secret Santa choose.</p>
          )}

          <PreferencesForm
            key={`${participant.id}:${participant.city}:${participant.preferences}:${participant.note}:${participant.exclusions.join(',')}`}
            participant={participant}
            otherParticipants={otherParticipants}
            drawCompleted={Boolean(exchange.assignments)}
            onSave={savePreferences}
          />
        </section>

        {confirmState && (
          <div className="confirm-modal-backdrop" role="presentation" onClick={() => setConfirmState(null)}>
            <div
              className="confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 id="confirm-modal-title">{confirmState.title}</h3>
              <p>{confirmState.description}</p>
              <div className="confirm-modal-actions">
                <button type="button" className="button button-outline" onClick={() => setConfirmState(null)}>Cancel</button>
                <button
                  type="button"
                  className={`button ${confirmState.danger ? 'button-danger' : 'button-primary'}`}
                  onClick={confirmState.onConfirm}
                >
                  {confirmState.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageMotion>
  )
}

function PreferencesForm({
  participant,
  otherParticipants,
  drawCompleted,
  onSave,
}: {
  participant: Participant
  otherParticipants: Participant[]
  drawCompleted: boolean
  onSave: (values: { city: string; preferences: string; note: string; exclusions: string[] }) => void
}) {
  const [city, setCity] = useState(participant.city)
  const [preferences, setPreferences] = useState(participant.preferences)
  const [note, setNote] = useState(participant.note)
  const [exclusions, setExclusions] = useState<string[]>(participant.exclusions)

  const toggleExclusion = (personId: string) => {
    setExclusions((current) => (
      current.includes(personId)
        ? current.filter((id) => id !== personId)
        : [...current, personId]
    ))
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSave({ city, preferences, note, exclusions })
  }

  return (
    <form className="preferences-form" onSubmit={handleSubmit}>
      <div className="form-section-title">
        <h3>City, preferences & exclusions</h3>
        <p>Your city and gift preferences help your assigned Secret Santa choose. Exclusions are applied during the draw.</p>
      </div>
      <label className="field preferences-city-field">
        <span>Your city</span>
        <input maxLength={100} value={city} onChange={(event) => setCity(event.target.value)} placeholder="e.g. Bengaluru" />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Sizes, colors, hobbies & interests</span>
          <textarea rows={3} value={preferences} onChange={(event) => setPreferences(event.target.value)} maxLength={800} placeholder="Favorite colors, hobbies, clothing size, allergies…" />
        </label>
        <label className="field">
          <span>Private note for your Santa</span>
          <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Anything else your gift giver should know?" />
        </label>
      </div>
      <fieldset className="exclusion-fieldset">
        <legend>People I should not draw <span className="optional-label">{drawCompleted ? 'Locked after draw' : 'Optional'}</span></legend>
        {otherParticipants.length ? (
          <div className="exclusion-options">
            {otherParticipants.map((person) => (
              <label key={person.id}>
                <input
                  type="checkbox"
                  checked={exclusions.includes(person.id)}
                  onChange={() => toggleExclusion(person.id)}
                  disabled={drawCompleted}
                />
                {person.name}
              </label>
            ))}
          </div>
        ) : (
          <p className="subtle-copy">Exclusions become available once other participants join.</p>
        )}
      </fieldset>
      <button type="submit" className="button button-outline">Save preferences <Check size={14} /></button>
    </form>
  )
}

function WishlistCard({ item, currency }: { item: WishlistItem; currency: Exchange['currency'] }) {
  const formattedPrice = formatItemPrice(item.price, currency)
  return (
    <article className="wishlist-card">
      <div className="wishlist-gift-icon"><Gift size={16} /></div>
      <div className="wishlist-card-copy">
        <strong>{item.name}</strong>
        {item.description && <p>{item.description}</p>}
        {item.url && <a href={item.url} target="_blank" rel="noreferrer">View gift idea <ArrowRight size={12} /></a>}
      </div>
      {formattedPrice && <span className="wishlist-price">{formattedPrice}</span>}
    </article>
  )
}
