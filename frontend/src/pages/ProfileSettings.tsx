import { useState, type FormEvent } from 'react'
import { Check, UserRound } from 'lucide-react'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'

export default function ProfileSettings() {
  const { profile, updateDisplayName } = useAppData()
  const [name, setName] = useState(profile?.name ?? '')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSaved(false)
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 60) {
      setError('Your name must be between 2 and 60 characters.')
      return
    }

    setSaving(true)
    try {
      await updateDisplayName(trimmed)
      setName(trimmed)
      setSaved(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your profile could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  if (!profile) return null

  return (
    <PageMotion>
      <div className="work-page profile-page">
        <p className="eyebrow"><span className="eyebrow-line" /> YOUR ACCOUNT</p>
        <div className="work-page-heading">
          <h1>Your <span>profile.</span></h1>
          <p>Keep your account details and the name your friends see up to date.</p>
        </div>

        <section className="profile-card" aria-labelledby="profile-card-title">
          <div className="profile-card-heading">
            <span className="profile-card-icon"><UserRound size={19} aria-hidden="true" /></span>
            <div><p className="section-kicker">PROFILE INFORMATION</p><h2 id="profile-card-title">Account details</h2></div>
          </div>
          <dl className="profile-details">
            <div><dt>Email address</dt><dd>{profile.email || 'No email address available'}</dd></div>
            <div><dt>Sign-in method</dt><dd>{profile.provider === 'google' ? 'Google' : 'Email and password'}</dd></div>
          </dl>
          <form className="profile-name-form" onSubmit={submit} noValidate>
            <label className="field" htmlFor="profile-display-name">
              <span>Display name</span>
              <input
                id="profile-display-name"
                value={name}
                onChange={(event) => { setName(event.target.value); setError(''); setSaved(false) }}
                autoComplete="name"
                minLength={2}
                maxLength={60}
                required
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            {saved && <p className="profile-saved" role="status"><Check size={15} /> Your display name has been updated.</p>}
            <div className="form-actions"><span className="required-note">This name appears in your dashboard and exchanges.</span><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
          </form>
        </section>
      </div>
    </PageMotion>
  )
}
