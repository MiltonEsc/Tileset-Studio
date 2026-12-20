import { Segmented } from '../ui/Segmented.jsx'
import { useI18n } from '../../i18n.jsx'

const OPTIONS = [1, 2, 3, 4].map(n => ({ value: n, label: String(n) }))

// Footprint of the prop, in tiles.
export function SizeSelector({ cols, rows, onChange, tileSize }) {
  const { tr } = useI18n()
  return (
    <div className="size-selector">
      <div className="field-row">
        <span className="field-label">{tr('Ancho', 'Width')}</span>
        <Segmented full size="sm" value={cols} onChange={n => onChange(n, rows)} options={OPTIONS} label={tr('Ancho en tiles', 'Width in tiles')} />
      </div>
      <div className="field-row">
        <span className="field-label">{tr('Alto', 'Height')}</span>
        <Segmented full size="sm" value={rows} onChange={n => onChange(cols, n)} options={OPTIONS} label={tr('Alto en tiles', 'Height in tiles')} />
      </div>
      <p className="hint">{tr('En tiles', 'In tiles')}: {cols} × {rows} ({cols * tileSize} × {rows * tileSize} px). {tr('Cambiar el tamaño vacía el lienzo.', 'Changing the size clears the canvas.')}</p>
    </div>
  )
}
