import { colorAtlas, recolor } from '../../core/palette.js'
import { useState, useMemo, useRef, useEffect } from 'react'
import { Btn } from './Btn.jsx'
import { useI18n } from '../../i18n.jsx'
import { sceneProject, profiles } from '../../core/scenes.js'
import { decodeGrid } from '../../core/materialGrid.js'
import { bakeMaterials } from '../../core/materialArt.js'
import { propByKey } from '../../core/profileArt.js'
import { tilesFromDefinition } from '../../core/tilesetDefinition.js'
import { computeIndexMap } from '../../core/autotile.js'


function Preview({ project }) {
  const ref = useRef(null)
  const { width, height, tile_size:size, layers:[layer] } = project
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    const source = {tiles:tilesFromDefinition(layer.tileset.definition, size),tileSize:size}
    const {indices,atlas} = bakeMaterials(colorAtlas(source,layer.tileset.profile.palette),computeIndexMap(decodeGrid(layer,width*height),width,height))
    ctx.clearRect(0, 0, width * size, height * size)
    indices.forEach((index, cell) => {
      if (index) ctx.putImageData(atlas.tiles[index], cell % width * size, Math.floor(cell / width) * size)
    })
    ctx.imageSmoothingEnabled=false
    for (const p of project.placed_props) {
      const a=propByKey[p.assetId]
      const sprite=document.createElement('canvas')
      sprite.width=a.cols*a.tileSize
      sprite.height=a.rows*a.tileSize
      sprite.getContext('2d').putImageData(new ImageData(recolor(a.pixels,layer.tileset.profile.palette),sprite.width,sprite.height),0,0)
      ctx.drawImage(sprite,p.x*size,p.y*size,a.cols*size,a.rows*size)
    }
  }, [project, layer, size, width, height])
  return <canvas ref={ref} className="project-preview" width={width * size} height={height * size} />
}

export function ProjectModal({ initialName, initialSize, initialSeed, onConfirm, onCancel }) {
  const { language } = useI18n()
  const es = language === 'es'
  const [name, setName] = useState(es && initialName === 'Untitled' ? 'Sin título' : initialName)
  const [size, setSize] = useState(initialSize)
  const [id,setId] = useState('classic')
  const template=id!=='classic'
  const [seed, setSeed] = useState(String(initialSeed ?? 4242))
  const valid = /^\d+$/.test(seed) && Number(seed) <= 0xffffffff
  const project = useMemo(() => template && valid ? sceneProject(id,size, Number(seed)) : null,
    [id, template, valid, size, seed])

  return (
    <div className="project-modal-overlay">
      <div className="project-modal" role="dialog" aria-modal="true" aria-labelledby="project-title"
        onKeyDown={e => { if (e.key === 'Escape') onCancel() }}>
        <h2 id="project-title" className="project-modal-title">{es ? 'Nuevo proyecto' : 'New project'}</h2>
        <label className="project-field">
          <span className="project-field-label">{es ? 'Nombre' : 'Name'}</span>
          <input autoFocus className="text-input" value={name} onChange={e => setName(e.target.value)} />
        </label>
        <label className="project-field">
          <span className="project-field-label">{es ? 'Punto de partida' : 'Starting point'}</span>
          <select className="text-input" value={id} onChange={e => {setId(e.target.value);if(e.target.value==='retro') setSize(16)}}>
            <option value="classic">{es ? 'En blanco' : 'Blank'}</option>
            {Object.entries(profiles).map(([key,labels])=><option key={key} value={key}>{labels[es?0:1]}</option>)}
          </select>
        </label>
        <div className="project-field">
          <span className="project-field-label">{es ? 'Tamaño de tile' : 'Tile size'}</span>
          <div className="project-size-grid">
            {[8,16,32,64].map(s => (
              <button key={s} aria-pressed={size === s} className={'project-size-btn' + (size === s ? ' on' : '')}
                onClick={() => setSize(s)}>{s} px</button>
            ))}
          </div>
        </div>
        {template && <>
          <label className="project-field">
            <span className="project-field-label">{es ? 'Semilla' : 'Seed'} · 48 × 24</span>
            <input className="text-input" inputMode="numeric" value={seed} aria-invalid={!valid}
              onChange={e => setSeed(e.target.value)} />
          </label>
          {project ? <Preview project={project} /> : <span role="alert">0 – 4294967295</span>}
          <div className="project-hint">{es ? 'Al crear se reemplazarán el nivel y el tileset actuales. Guarda antes los cambios.' :
            'Creating replaces the current level and tileset. Save your changes first.'}</div>
        </>}
        <div className="project-modal-actions">
          <Btn variant="outline" onClick={onCancel}>{es ? 'Cancelar' : 'Cancel'}</Btn>
          <Btn variant="primary" disabled={template && !valid}
            onClick={() => onConfirm({ name:name.trim() || (es ? 'Sin título' : 'Untitled'), size, project })}>
            {es ? 'Crear proyecto' : 'Create project'}
          </Btn>
        </div>
      </div>
    </div>
  )
}
