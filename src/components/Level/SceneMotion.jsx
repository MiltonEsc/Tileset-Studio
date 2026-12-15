import {useEffect,useRef} from 'react'
import {animateScene} from '../../core/sceneMotion.js'

export function SceneMotion({width,height,placed,assets,profile}){
  const ref=useRef(null)
  useEffect(()=>animateScene(ref.current,width,height,placed,assets,profile),
    [width,height,placed,assets,profile])
  return <canvas className="scene-motion" aria-hidden="true" ref={ref}/>
}
