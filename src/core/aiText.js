import {requestArt} from './openAI.js'
export async function generateText({prompt,system='',signal,palette=false,revision=false}){
  const result=await requestArt({kind:'text',prompt,system,palette,...(revision?{revision:true}:{})},signal)
  if(typeof result.text!=='string'||!result.text.trim())throw Error('Invalid OpenAI response')
  return result.text
}
