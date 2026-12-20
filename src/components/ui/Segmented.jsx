import { Icon } from './Icon.jsx'

// Segmented control. options: array of { value, label, icon? } (or plain values).
// The selected option is a raised neutral surface: solid accent is for main actions.
export function Segmented({ options, value, onChange, size = 'md', full, label }) {
  return (
    <div className={`segmented segmented-${size} ${full ? 'is-full' : ''}`} role="group" aria-label={label}>
      {options.map((o) => {
        const item = typeof o === 'object' ? o : { value: o, label: o }
        return (
          <button key={item.value} type="button" aria-pressed={item.value === value} onClick={() => onChange(item.value)}>
            {item.icon && <Icon name={item.icon} size={15} />}
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
