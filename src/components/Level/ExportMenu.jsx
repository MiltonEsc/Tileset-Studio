import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icon.jsx'
import { useI18n } from '../../i18n.jsx'
import { packageIssues, createPackage } from '../../core/levelPackage.js'
import { exportLevelTiled, exportLevelGodot, exportLevelUnity } from '../../core/exportLevel.js'

export function ExportMenu({exportCtx,onExportLevel,onImportLevel,exportLevelPNG,askSafety}) {
  const {t,language}=useI18n()
  const es=language==='es'
  const [open,setOpen]=useState(false)
  const [pending,setPending]=useState(null)
  const busy=!!pending
  const [error,setError]=useState(false)
  const missing=open ? packageIssues(exportCtx) : []
  useEffect(()=>{
    if(!busy) return
    setError(false)
    let current=true
    createPackage(pending).then(bytes=>{
      if(!current) return
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}))
      a.download='level.zip'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }).catch(()=>{if(current)setError(true)}).finally(()=>{if(current)setPending(null)})
    return ()=>{current=false}
  },[pending])

  return <details onToggle={e=>setOpen(e.currentTarget.open)} onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary").focus()}}} className="level-toolbar-menu export-menu">
          <summary><Icon name="download" size={14} /> {t('export')}</summary>
          <div className="level-toolbar-popover export-popover">
            <button disabled={busy||!!missing.length} onClick={()=>setPending(exportCtx)}>{busy?'...':es?'Paquete ZIP':'ZIP package'}</button>
            {!!missing.length && <small role="alert">{es?'Faltan recursos':'Missing resources'} {missing.join(', ')}</small>}
            {error && <small role="alert">{es?'Error al crear el ZIP':'Could not create ZIP'}</small>}
            <button onClick={onExportLevel}>Project JSON</button>
            <button onClick={exportLevelPNG}>PNG image</button>
            <button onClick={() => exportLevelTiled(exportCtx)}>Tiled (.tmj)</button>
            <button onClick={() => exportLevelGodot(exportCtx)}>Godot</button>
            <button onClick={() => exportLevelUnity(exportCtx)}>Unity</button>
            <label className="level-import-action">
              Import JSON
              <input type="file" accept=".json" onChange={e => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                askSafety({ title: `Import “${file.name}”`, message: 'Importing will replace the current canvas with the selected project file.', confirmLabel: 'Import level' },
                  () => onImportLevel({ target: { files: [file], value: '' } }))
              }} />
            </label>
          </div>
        </details>
}
