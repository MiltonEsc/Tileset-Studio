import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n.jsx'

// Shows the base tile repeated in a 3×3 mosaic so the user can check seamlessness.
export function TilePreviewMosaic({ pixels, tileSize }) {
  const { tr } = useI18n()
  const canvasRef = useRef(null)
  const REPEAT = 3
  // Scale each repeated tile to ~48px so the mosaic stays a sane size at any tile size
  const SCALE = Math.max(1, Math.round(48 / tileSize))
  const cell = tileSize * SCALE

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false

    const tmp = document.createElement('canvas')
    tmp.width = tileSize
    tmp.height = tileSize
    const expected = tileSize * tileSize * 4; const data = pixels.length === expected ? pixels : new Uint8ClampedArray(expected); data.set(pixels.subarray(0, Math.min(pixels.length, expected))); tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), tileSize, tileSize), 0, 0)

    for (let ry = 0; ry < REPEAT; ry++) {
      for (let rx = 0; rx < REPEAT; rx++) {
        ctx.drawImage(tmp, 0, 0, tileSize, tileSize, rx * cell, ry * cell, cell, cell)
      }
    }
  }, [pixels, tileSize, cell])

  return (
    <div className="tile-mosaic">
      <span className="tool-meta">{tr('Repetido 3×3', 'Repeated 3×3')}</span>
      <canvas
        ref={canvasRef}
        width={REPEAT * cell}
        height={REPEAT * cell}
        className="tile-mosaic-canvas"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  )
}
