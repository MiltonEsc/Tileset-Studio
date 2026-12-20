import { useState, useEffect, useRef } from 'react'

// Editable color row: swatch + label + hex (click swatch opens native picker).
// Uses local state & 50ms debounce so dragging the native color picker is ultra-responsive
// without locking the thread with heavy 48-tile autotile recalculations on every single pixel move.
export function ColorRow({ label, value, onChange }) {
  const [localValue, setLocalValue] = useState(value)
  const timerRef = useRef(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // Keep local value in sync if parent prop changes (e.g. preset pick, shuffle, reset)
  useEffect(() => {
    setLocalValue(value)
  }, [value])

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handleChange = (e) => {
    const newVal = e.target.value
    setLocalValue(newVal)

    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }

    timerRef.current = setTimeout(() => {
      onChangeRef.current(newVal)
    }, 250)
  }

  return (
    <label className="color-row">
      <span className="color-row-swatch" style={{ background: localValue }}>
        <input type="color" value={localValue} onChange={handleChange} />
      </span>
      <span className="color-row-label">{label}</span>
      <span className="color-row-hex">{String(localValue).toUpperCase()}</span>
    </label>
  )
}
