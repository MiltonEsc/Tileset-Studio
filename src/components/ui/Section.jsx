import { useState } from 'react'
import { Icon } from './Icon.jsx'

// Collapsible panel section.
export function Section({ title, icon, right, children, defaultOpen = true, dense }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={`section ${dense ? 'section-dense' : ''}`}>
      <div
        className="section-head"
        role="button" tabIndex={0} aria-expanded={open}
        onKeyDown={event=>{
          if(event.target!==event.currentTarget) return
          if(event.key==='Escape') setOpen(false)
          if(event.key===' ' || event.key==='Enter'){
            event.preventDefault()
            setOpen(value=>!value)
          }
        }}
        onClick={() => setOpen(!open)}
      >
        {icon && <Icon name={icon} size={16} />}
        <span className="section-title">{title}</span>
        {right}
        <Icon name="chevron" size={14} className="section-chevron" />
      </div>
      {open && <div className="section-body">{children}</div>}
    </div>
  )
}
