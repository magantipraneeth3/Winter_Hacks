import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarDays, Gift } from 'lucide-react'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'
import { makeParticipant, newId, type Exchange } from '../services/exchangeStore'

const currencies = ['INR', 'USD', 'EUR', 'GBP'] as const
type Currency = typeof currencies[number]

export default function CreateEvent() {
  const navigate = useNavigate()
  const { profile, generateInvitationCode, createExchange } = useAppData()
  const [today] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [values, setValues] = useState({
    name: '',
    organizerCity: '',
    budgetMin: '',
    budgetMax: '',
    currency: 'INR' as Currency,
    date: '',
    deadline: '',
    description: '',
    city: '',
    participantLimit: '20',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const min = Number(values.budgetMin)
    const max = Number(values.budgetMax)
    const limit = Number(values.participantLimit)
    if (values.name.trim().length < 3) return setError('Exchange name must be at least 3 characters.')
    if (!profile) return setError('Please sign in before creating an exchange.')
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) {
      return setError('Enter a valid budget range. The maximum must be at least the minimum.')
    }
    if (!values.date || values.date < today || !values.deadline || values.deadline < today || values.deadline > values.date) {
      return setError('Choose today or future dates, with the delivery deadline on or before the exchange date.')
    }
    if (!values.city.trim() || !Number.isInteger(limit) || limit < 2 || limit > 100) {
      return setError('Add a location and set a participant limit between 2 and 100.')
    }
    if (!values.organizerCity.trim()) {
      return setError('Add your city so your Secret Santa knows where to ship or deliver your gift.')
    }

    setSaving(true)
    try {
      const organizerProfile = { ...profile, city: values.organizerCity.trim() }
      const exchange: Exchange = {
        id: newId(),
        code: generateInvitationCode(),
        name: values.name.trim(),
        organizerId: profile.id,
        organizerName: profile.name,
        organizerEmail: profile.email,
        budgetMin: min,
        budgetMax: max,
        currency: values.currency,
        date: values.date,
        deadline: values.deadline,
        description: values.description.trim(),
        city: values.city.trim(),
        participantLimit: limit,
        registrationOpen: true,
        createdAt: new Date().toISOString(),
        participants: [makeParticipant(organizerProfile)],
        assignments: null,
      }
      createExchange(exchange)
      navigate(`/events/${exchange.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The exchange could not be saved.')
      setSaving(false)
    }
  }

  return (
    <PageMotion>
      <div className="form-page">
        <button type="button" className="back-link button-link" onClick={() => navigate('/dashboard')}><ArrowLeft size={15} /> Back to overview</button>
        <div className="form-intro">
          <p className="eyebrow"><span className="eyebrow-line" /> START SOMETHING LOVELY</p>
          <h1>Create an <span>exchange.</span></h1>
          <p>Set the details, invite your people, and let the holiday magic begin.</p>
        </div>
        <form className="form-main-card event-form" onSubmit={submit} noValidate>
          <div className="form-section-title"><h2>The essentials</h2><p>Every exchange needs a host, a date, and a comfortable budget.</p></div>
          <div className="field-row">
            <label className="field"><span>Exchange name</span><input required minLength={3} maxLength={80} value={values.name} onChange={(event) => set('name', event.target.value)} placeholder="The Winter Book Club" /></label>
            <label className="field"><span>Organizer</span><input value={profile?.name ?? ''} readOnly aria-readonly="true" /></label>
          </div>
          <div className="field-row">
            <label className="field"><span>Your city</span><input required maxLength={100} value={values.organizerCity} onChange={(event) => set('organizerCity', event.target.value)} placeholder="e.g. Bengaluru" /></label>
            <label className="field"><span>Exchange location</span><input required maxLength={100} value={values.city} onChange={(event) => set('city', event.target.value)} placeholder="Hyderabad or Online" /></label>
            {profile?.email && (
              <label className="field"><span>Organizer email</span><input type="email" value={profile.email} readOnly aria-readonly="true" /></label>
            )}
          </div>
          <div className="field-row">
            <label className="field"><span>Minimum gift budget</span><input required type="number" min="1" step="0.01" value={values.budgetMin} onChange={(event) => set('budgetMin', event.target.value)} placeholder="20" /></label>
            <label className="field"><span>Maximum gift budget</span><input required type="number" min="1" step="0.01" value={values.budgetMax} onChange={(event) => set('budgetMax', event.target.value)} placeholder="50" /></label>
            <label className="field"><span>Currency</span><select value={values.currency} onChange={(event) => set('currency', event.target.value)}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
          </div>
          <div className="field-row">
            <label className="field"><span>Exchange date</span><input required type="date" min={today} value={values.date} onChange={(event) => set('date', event.target.value)} /></label>
            <label className="field"><span>Gift delivery deadline</span><input required type="date" min={today} value={values.deadline} onChange={(event) => set('deadline', event.target.value)} /></label>
            <label className="field"><span>Participant limit</span><input required type="number" min="2" max="100" step="1" value={values.participantLimit} onChange={(event) => set('participantLimit', event.target.value)} /></label>
          </div>
          <label className="field"><span>Exchange description <span className="optional-label">Optional</span></span><textarea rows={3} maxLength={500} value={values.description} onChange={(event) => set('description', event.target.value)} placeholder="Share the little details that make this exchange special." /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions"><span className="required-note"><CalendarDays size={14} /> Dates, location, and budget are required</span><button type="submit" className="button button-primary" disabled={saving}><Gift size={16} /> Create exchange <ArrowRight size={16} /></button></div>
        </form>
      </div>
    </PageMotion>
  )
}
