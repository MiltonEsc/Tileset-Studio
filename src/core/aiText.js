import {requestArt} from './openAI.js'
export async function generateText({prompt,system='',signal,palette=false}){
  const result=await requestArt({kind:'text',prompt,system,palette},signal)
  if(typeof result.text!=='string'||!result.text.trim())throw Error('Invalid OpenAI response')
  return result.text
}
