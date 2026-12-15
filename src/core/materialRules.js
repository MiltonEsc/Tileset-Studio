import { pickVariant } from './tileVariants.js'
import { ORIGINAL } from './materialGrid.js'

// Tuples are [owner, neighbour, priority]. Only the owner draws the band.
const rules = [[2,1,10],[3,1,20],[3,2,20],[4,1,30],[4,2,30],[4,3,40],[6,1,10],[6,2,20],[6,3,20],[4,6,40]]
const priorities = new Map(rules.map(([a,b,p]) => [a*7+b,p]))
export const priority = (a,b) => priorities.get(a*7+b) || 0
export const MATERIAL_KEY = 1 << 24
export const DUAL_KEY = MATERIAL_KEY + 7**9
export const GRAIN_STEP = 1 << 26

// Nine base-7 digits plus the material offset fit below 2^26. Returning null delegates to the native
// atlas. Empty cells retain the original sentinel for each connection mode.
export function materialKey(grid,w,h,x,y,border,mode) {
  const center = grid[y*w+x]
  const sample = (dx,dy) => {
    const u=x+dx, v=y+dy
    return u<0 || v<0 || u>=w || v>=h ? (border ? center || ORIGINAL : 0) : grid[v*w+u]
  }
  // Adjacent cells occupy disjoint grain groups, including diagonal neighbours.
  const grain = ((x&1)+2*(y&1))*3+pickVariant(x+17,y+53,3)
  if (mode === 'dual-grid-15') {
    const corners = [center,sample(1,0),sample(0,1),sample(1,1)]
    if (!corners.some(id=>id && id!==ORIGINAL)) return null
    return grain*GRAIN_STEP + DUAL_KEY + corners.reduceRight((n,id)=>n*7+id,0)
  }
  if (!center || center === ORIGINAL) return null
  const edge = (dx,dy) => {
    const id = sample(dx,dy)
    return !id || priority(center,id) ? id : center
  }
  const digits = [center,edge(0,-1),edge(1,0),edge(0,1),edge(-1,0)]
  if (mode === 'blob47') {
    for (const [dx,dy] of [[1,-1],[1,1],[-1,1],[-1,-1]]) {
      // Only exposed concave corners contribute a diagonal.
      digits.push(edge(dx,0) === center && edge(0,dy) === center ? edge(dx,dy) : center)
    }
  } else digits.push(center,center,center,center)
  return grain*GRAIN_STEP + MATERIAL_KEY + digits.reduceRight((n,id)=>n*7+id,0)
}

export function missingTransitions(grid,width) {
  const pairs = new Map()
  for (let i=0;i<grid.length;i++) {
    const a = grid[i]
    if (!a) continue
    for (const offset of [1,width]) {
      if (offset===1 && width>1 && i%width===width-1) continue
      const b = grid[i+offset]
      if (!b || a===b || priority(a,b) || priority(b,a)) continue
      const key = [Math.min(a,b),Math.max(a,b)].join('/')
      if (!pairs.has(key)) pairs.set(key,{a,b,x:i%width,y:Math.floor(i/width)})
    }
  }
  return [...pairs.values()]
}
