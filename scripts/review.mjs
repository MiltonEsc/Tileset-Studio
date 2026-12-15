import {chromium} from 'playwright'
const browser = await chromium.launch()
console.log(browser.version())
const page = await browser.newPage({viewport:{width:1600,height:960},locale:'en-US'})
await page.route('**/*', r=>r.request().url().startsWith('http://127.0.0.1:3000/')?r.continue():r.abort())
page.on('pageerror',console.error)
await page.goto('http://127.0.0.1:3000/')
const shot = async name=>{
  await page.waitForTimeout(900)
  await page.screenshot({path:'docs/visual/'+process.argv[2]+'-'+name+'.png'})
}
const click = text=>page.getByText(text,{exact:true}).first().click({timeout:4000})
const menu=()=>page.locator('details:has(.export-popover) summary').click({timeout:5000})
async function openFile(path){
  await menu()
  await page.locator('.level-import-action input').setInputFiles(path)
  await click('Import level')
  await page.waitForTimeout(700)
  if (await page.locator('.export-popover').isVisible()) await menu()
}
await page.locator('.project-modal input').first().fill('Demo')
await shot('editor')
await click('OK')
await click('Niveles')
await openFile('docs/fixtures/autotile.json')
await shot('level')
await menu()
await shot('export')
await browser.close()

