import {requestArt} from './openAI.js'
export async function generateText({prompt,system='',signal,palette=false,platform=false,revision=false,scene=false,critique=false,reference,previous,image,style=false}){
  const result=await requestArt({kind:'text',prompt,system,palette,...(scene?{scene:true,reference}:{}),...(revision?{revision:true}:{}),...(critique?{critique:true,...(image?{image}:{})}:{}),...(style?{style:true,image}:{}),...(platform?{platform:true}:{}),...(scene&&previous?{previous}:{})},signal)
  if(typeof result.text!=='string'||!result.text.trim())throw Error('Invalid OpenAI response')
  return result.text
}
