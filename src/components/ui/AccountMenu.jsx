import { useEffect, useRef } from 'react'
import { Icon } from './Icon.jsx'
import { Segmented } from './Segmented.jsx'
import { useI18n } from '../../i18n.jsx'

// Closes an open <details> menu on outside click or Escape.
export function useMenuDismiss(ref) {
  useEffect(() => {
    const close = e => {
      const menu = ref.current
      if (!menu?.open) return
      if (e.type === 'keydown') {
        if (e.key !== 'Escape') return
        menu.open = false
        menu.querySelector('summary').focus()
      } else if (!menu.contains(e.target)) menu.open = false
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [ref])
}

// Preferences and session: things that are set once, out of the way of the work.
export function AccountMenu({ auth, theme, onTheme }) {
  const { t, tr, language, setLanguage } = useI18n()
  const ref = useRef(null)
  useMenuDismiss(ref)
  const email = auth?.user?.email
  return (
    <details className="account-menu" ref={ref}>
      <summary aria-label={tr('Cuenta y preferencias', 'Account and preferences')} title={tr('Cuenta y preferencias', 'Account and preferences')}>
        <Icon name={email ? 'user' : 'settings'} size={17} />
      </summary>
      <div className="menu-popover">
        {email && <p className="account-email" title={email}>{email}</p>}
        <div className="menu-row">
          <span>{tr('Tema', 'Theme')}</span>
          <Segmented size="sm" value={theme} onChange={next => next !== theme && onTheme()} label={tr('Tema', 'Theme')}
            options={[{ value: 'dark', label: t('dark'), icon: 'moon' }, { value: 'light', label: t('light'), icon: 'sun' }]} />
        </div>
        <div className="menu-row">
          <span>{t('language')}</span>
          <Segmented size="sm" value={language} onChange={setLanguage} label={t('language')}
            options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />
        </div>
        {email && <button className="menu-item account-signout" onClick={auth.signOut}>{t('signOut')}</button>}
      </div>
    </details>
  )
}
