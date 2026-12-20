import { useState } from 'react'
import { useAuth } from '../../hooks/useAuth.js'
import { Btn } from '../ui/Btn.jsx'
import { Icon } from '../ui/Icon.jsx'
import { useI18n } from '../../i18n.jsx'

export function AuthGate({ children }) {
  const auth = useAuth()
  const { tr } = useI18n()

  if (!auth.configured) return children(auth)
  if (auth.loading) {
    return (
      <div className="auth-screen">
        <div className="auth-card"><p className="auth-note">{tr('Abriendo tu sesión…', 'Opening your session…')}</p></div>
      </div>
    )
  }
  if (auth.recovery) return <RecoveryScreen auth={auth} />
  if (!auth.user) return <AuthScreen auth={auth} />
  return children(auth)
}

function AuthScreen({ auth }) {
  const { t, tr, language, setLanguage } = useI18n()
  // 'signin' | 'signup' | 'reset'
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const switchMode = (next) => { setMode(next); setError('') }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      if (mode === 'signin') {
        await auth.signIn(email, password)
      } else if (mode === 'signup') {
        await auth.signUp(email,password)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const titles = { signin: t('signIn'), signup: t('createAccount'), reset: t('resetPassword') }
  const ctas   = { signin: t('signIn'), signup: t('createAccount'), reset: t('resetPassword') }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <div className="brand-mark"><Icon name="grid" size={19} /></div>
          <span className="brand-name">Tileset Studio</span>
          <select className="language-select" value={language} onChange={e => setLanguage(e.target.value)} aria-label={t('language')}>
            <option value="es">Español</option><option value="en">English</option>
          </select>
        </div>
        <h1 className="auth-title">{titles[mode]}</h1>

        {mode!=="reset"&&<>
        <label className="field-label" htmlFor="auth-email">{tr('Correo', 'Email')}</label>
        <input id="auth-email" className="text-input" type="email" required
          autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></>}

        {mode !== 'reset' && (
          <>
            <label className="field-label" htmlFor="auth-password">{t('password')}</label>
            <input id="auth-password" className="text-input" type="password" required minLength={8}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password} onChange={e => setPassword(e.target.value)} />
          </>
        )}

        {error && <p className="auth-error" role="alert">{error}</p>}

        {/* Btn renders a <button> without an explicit type → submits the form. */}
        {mode==='reset'?<p className="hint">{language==='es'?'En la carpeta del proyecto ejecuta':'In the project folder run'} <code>docker compose exec app node server/main.js recover correo@ejemplo.com</code></p>:
          <Btn variant="primary" full disabled={busy} style={{marginTop:14}}>{busy?t('working'):ctas[mode]}</Btn>}

        <div className="auth-links">
          {mode !== 'signin' && (
            <button type="button" className="auth-link" onClick={() => switchMode('signin')}>{t('signIn')}</button>
          )}
          {mode !== 'signup' && (
            <button type="button" className="auth-link" onClick={() => switchMode('signup')}>{t('createAccount')}</button>
          )}
          {mode !== 'reset' && (
            <button type="button" className="auth-link" onClick={() => switchMode('reset')}>{t('forgotPassword')}</button>
          )}
        </div>
      </form>
    </div>
  )
}

// Shown after the user lands from a local recovery link.
function RecoveryScreen({ auth }) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      await auth.updatePassword(password)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <div className="brand-mark"><Icon name="grid" size={19} /></div>
          <span className="brand-name">Tileset Studio</span>
        </div>
        <h1 className="auth-title">{t('setNewPassword')}</h1>

        <label className="field-label" htmlFor="auth-new-password">{t('newPassword')}</label>
        <input id="auth-new-password" className="text-input" type="password" required minLength={8}
          autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />

        {error && <p className="auth-error" role="alert">{error}</p>}

        <Btn variant="primary" full disabled={busy} style={{ marginTop: 14 }}>
          {busy ? t('working') : t('savePassword')}
        </Btn>
      </form>
    </div>
  )
}
