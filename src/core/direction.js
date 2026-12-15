export const directionDefaults={
  version:1,vegetation:65,height:60,roots:50,stones:45,rockSize:60,
  light:'left',intensity:65,decoration:'none',density:25,accent:'#ffcc42',budget:16,variation:80,
}
export const ranges=['vegetation','height','roots','stones','rockSize','intensity','density','variation']
const percent={type:'integer',minimum:0,maximum:100}
const fields={
  ...Object.fromEntries(ranges.map(k=>[k,percent])),
  light:{type:'string',enum:['left','right']},
  decoration:{type:'string',enum:['none','flowers','mushrooms','crystals']},
  accent:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},
  budget:{type:'integer',enum:[8,16,24,32]},
}
export const directionSchema={type:'object',additionalProperties:false,properties:fields,required:Object.keys(fields)}

export function readDirection(input){
  if(!input || (input.version!==undefined&&input.version!==1))return null
  const art={version:1}
  for(const [key,field] of Object.entries(fields)){
    const v=input[key]
    if(field.enum?!field.enum.includes(v):field.pattern?typeof v!=='string'||!/^#[a-fA-F0-9]{6}$/.test(v):
      !Number.isInteger(v)||v<0||v>100)return null
    art[key]=v
  }
  return art
}
