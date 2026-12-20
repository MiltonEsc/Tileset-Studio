import { Icon } from './Icon.jsx'

// Button. variant: primary | accentSoft | solid | ghost | outline | danger.
// No explicit type, so inside a form it submits.
export function Btn({ children, variant = 'ghost', size = 'md', active, icon, onClick, title, style, full, disabled, ...rest }) {
  return (
    <button
      className={`btn btn-${active ? 'primary' : variant} btn-${size} ${full ? 'is-full' : ''}`}
      title={title} onClick={disabled ? undefined : onClick} disabled={disabled} style={style} {...rest}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      {children}
    </button>
  )
}
