import { useState, type FormEvent } from 'react'
import { House, LockKeyhole, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'

export function Topbar({
  onSignOut,
  isSigningOut,
}: {
  onSignOut?: () => void
  isSigningOut?: boolean
}) {
  return (
    <header className="topbar">
      <a className="brand" href="#main-content" aria-label="Family Board home">
        <span className="brand-mark" aria-hidden="true">
          <House size={20} strokeWidth={2.3} />
        </span>
        <span>Family Board</span>
      </a>
      {onSignOut ? (
        <button
          className="sign-out-button"
          type="button"
          onClick={onSignOut}
          disabled={isSigningOut}
        >
          <LogOut size={17} aria-hidden="true" />
          {isSigningOut ? 'Signing out' : 'Sign out'}
        </button>
      ) : null}
    </header>
  )
}

export function LoadingScreen() {
  return (
    <div className="app-shell">
      <Topbar />
      <main id="main-content" className="centered-page" aria-live="polite">
        <RefreshCw className="loading-icon" size={28} aria-hidden="true" />
        <h1>Opening the family board</h1>
      </main>
    </div>
  )
}

export function FullPageMessage({
  title,
  message,
  actionLabel,
  onAction,
  onSignOut,
}: {
  title: string
  message: string
  actionLabel: string
  onAction: () => void
  onSignOut?: () => void
}) {
  return (
    <div className="app-shell">
      <Topbar onSignOut={onSignOut} />
      <main id="main-content" className="centered-page">
        <RefreshCw size={28} aria-hidden="true" />
        <h1>{title}</h1>
        <p>{message}</p>
        <button className="primary-button" type="button" onClick={onAction}>
          {actionLabel}
        </button>
      </main>
    </div>
  )
}

export function SignInScreen({
  message,
  onSignIn,
}: {
  message: string
  onSignIn: (accessCode: string) => Promise<string | undefined>
}) {
  const [accessCode, setAccessCode] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (accessCode.length === 0) {
      setError('Enter the family access code.')
      return
    }

    setIsSubmitting(true)
    setError('')
    const signInError = await onSignIn(accessCode)
    if (signInError !== undefined) setError(signInError)
    setIsSubmitting(false)
  }

  return (
    <div className="app-shell auth-shell">
      <Topbar />
      <main id="main-content" className="auth-page">
        <section className="auth-card" aria-labelledby="sign-in-title">
          <span className="auth-icon" aria-hidden="true">
            <LockKeyhole size={26} />
          </span>
          <p className="eyebrow">Our private family space</p>
          <h1 id="sign-in-title">Open the Family Board</h1>
          <p className="auth-intro">
            Enter the shared family access code to see and update our tasks.
          </p>
          {message ? <p className="auth-message" role="status">{message}</p> : null}
          <form onSubmit={(event) => void submit(event)} noValidate>
            <label htmlFor="access-code">Family access code</label>
            <input
              id="access-code"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={accessCode}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'access-code-error' : undefined}
              onChange={(event) => {
                setAccessCode(event.target.value)
                setError('')
              }}
              disabled={isSubmitting}
            />
            {error ? (
              <p className="field-error auth-error" id="access-code-error" role="alert">
                {error}
              </p>
            ) : null}
            <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>
              <ShieldCheck size={18} aria-hidden="true" />
              {isSubmitting ? 'Opening board' : 'Open board'}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
