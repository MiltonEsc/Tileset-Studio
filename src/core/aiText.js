import {requestArt} from './openAI.js'
export async function generateText({prompt,system='',signal,palette=false,revision=false,scene=false,critique=false,reference}){
  const result=await requestArt({kind:'text',prompt,system,palette,...(scene?{scene:true,reference}:{}),...(revision?{revision:true}:{}),...(critique?{critique:true}:{})},signal)
  if(typeof result.text!=='string'||!result.text.trim())throw Error('Invalid OpenAI response')
  return result.text
}
