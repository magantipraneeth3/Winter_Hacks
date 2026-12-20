import { useState, type FormEvent } from 'react'
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Gift, Sparkles } from 'lucide-react'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'

export default function JoinEvent() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { profile, exchanges, findExchangeByCode, joinExchange } = useAppData()
  const [code, setCode] = useState(searchParams.get('code')?.trim().toUpperCase() ?? '')
  const [city, setCity] = useState('')
  const [error, setError] = useState('')
  const [alreadyJoinedExchangeId, setAlreadyJoinedExchangeId] = useState('')
  const [joining, setJoining] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setAlreadyJoinedExchangeId('')

    if (!profile) return setError('Please sign in before joining an exchange.')
    const normalizedCode = code.trim().toUpperCase()
    if (!normalizedCode) return setError('Enter an invitation code to continue.')

    const trimmedCity = city.trim()
    if (!trimmedCity) {
      return setError('Enter your city so your Secret Santa knows your location.')
    }

    const existing = exchanges.find((exchange) => exchange.code === normalizedCode
      && exchange.participants.some((person) => person.id === profile.id))
    if (existing) {
      setAlreadyJoinedExchangeId(existing.id)
      return setError(`You have already joined “${existing.name}”.`)
    }

    setJoining(true)
    try {
      const preview = await findExchangeByCode(normalizedCode)
      if (!preview.registrationOpen || preview.drawReady) {
        throw new Error('Registration for this exchange is closed.')
      }
      if (preview.participantCount >= preview.participantLimit) {
        throw new Error('This exchange has reached its participant limit.')
      }
      const exchange = await joinExchange(normalizedCode, trimmedCity, profile.country)
      navigate(`/events/${exchange.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'You couldn’t be added to this exchange.')
      setJoining(false)
    }
  }

  return (
    <PageMotion>
      <div className="form-page join-page">
        <NavLink to="/dashboard" className="back-link"><ArrowLeft size={15} /> Back to overview</NavLink>
        <div className="form-intro">
          <p className="eyebrow"><span className="eyebrow-line" /> YOU’RE INVITED</p>
          <h1>Join the <span>good fun.</span></h1>
          <p>Enter your invitation code to join as {profile?.name}.</p>
        </div>
        <section className="join-card">
          <div className="join-art"><Gift size={27} strokeWidth={1.5} /><Sparkles className="join-art-sparkle" size={14} aria-hidden="true" /></div>
          <form className="join-form" onSubmit={submit} noValidate>
            <label className="field">
              <span>Invitation code</span>
              <input
                className="code-input"
                required
                maxLength={8}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase())
                  setError('')
                  setAlreadyJoinedExchangeId('')
                }}
                placeholder="e.g. WNTR24AB"
                autoCapitalize="characters"
                autoComplete="off"
              />
            </label>
            <label className="field">
              <span>Your city</span>
              <input
                required
                maxLength={100}
                value={city}
                onChange={(event) => {
                  setCity(event.target.value)
                  setError('')
                }}
                placeholder="e.g. Hyderabad"
                autoComplete="address-level2"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                <span>
                  {error}{' '}
                  {alreadyJoinedExchangeId && (
                    <NavLink className="auth-text-link" to={`/events/${alreadyJoinedExchangeId}`}>
                      Open exchange →
                    </NavLink>
                  )}
                </span>
              </p>
            )}
            <button type="submit" className="button button-primary join-submit" disabled={joining}><span>Join exchange</span><ArrowRight size={16} /></button>
          </form>
          <div className="join-divider"><span /> NEW TO SECRET SANTA? <span /></div>
          <NavLink to="/events/new" className="join-create-link">Start an exchange of your own <ArrowRight size={14} /></NavLink>
        </section>
      </div>
    </PageMotion>
  )
}
