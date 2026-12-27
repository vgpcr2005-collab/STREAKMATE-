import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const stamp=Date.now()
async function account(prefix){
  const context=await browser.newContext({viewport:{width:390,height:850},timezoneId:'Asia/Kolkata'})
  async function call(action,data,status=200){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const json=await response.json()
    assert.equal(response.status(),status,JSON.stringify(json))
    return json
  }
  const username=prefix+stamp
  await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:prefix,private:true,bio:''}})
  return {context,habit:(operation,payload={},status)=>call('habits',{operation,...payload},status)}
}
try{
  const owner=await account('habituser')
  const other=await account('habitother')
  const page=await owner.context.newPage()
  page.setDefaultTimeout(8000)
  page.on('dialog',dialog=>dialog.accept())
  const response=await page.goto(origin+'/habits')
  assert.match(response.headers()['content-type'],/text\/html/)
  await page.getByRole('heading',{name:'My habits'}).waitFor()
  await page.getByRole('button',{name:'New habit',exact:true}).click()
  await page.getByLabel('Habit name').fill('Morning walk')
  await page.getByLabel('Category',{exact:true}).fill('Walking and Running')
  await page.getByLabel('Daily target').fill('20')
  await page.getByLabel('Unit',{exact:true}).fill('minutes')
  await page.getByRole('button',{name:'Create habit',exact:true}).click()
  await page.getByRole('heading',{name:'Morning walk'}).waitFor()
  await page.getByRole('button',{name:'Use target'}).click()
  const file=await sharp({create:{width:64,height:48,channels:3,background:'#8555ee'}}).png().toBuffer()
  await page.locator('input[type=file]').setInputFiles({name:'walk.png',mimeType:'image/png',buffer:file})
  await page.getByAltText('Selected proof').waitFor()
  await page.getByRole('button',{name:'Save check-in'}).click()
  await page.getByText('20 / 20 minutes').waitFor()
  const overview=await owner.habit('overview')
  assert.match(overview.timezone,/^Asia\/(Kolkata|Calcutta)$/)
  assert.equal(overview.categories[0].current_streak,1)
  const {id:habitId}=overview.habits[0]
  await other.habit('proof',{habitId,day:overview.today},400)
  await other.habit('checkin',{habitId,day:overview.today,amount:20},400)
  assert.equal((await other.habit('overview')).habits.length,0)
  await page.getByRole('button',{name:'Streaks & calendar'}).click()
  await page.getByRole('button',{name:overview.today+', complete',exact:true}).click()
  await page.getByRole('button',{name:'View proof'}).click()
  const proof=page.getByAltText('Habit check-in proof')
  await proof.waitFor()
  assert(await proof.evaluate(img=>img.complete&&img.naturalWidth===64))
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const currentHeading=await page.locator('.habit-calendar h3').first().textContent()
  await page.getByRole('button',{name:'Previous month'}).click()
  await page.waitForFunction(heading=>document.querySelector('.habit-calendar h3')?.textContent!==heading,currentHeading)
  await page.getByRole('button',{name:'Next month'}).click()
  await page.getByRole('button',{name:overview.today+', complete',exact:true}).waitFor()
  await page.getByRole('button',{name:'Today',exact:true}).click()
  await page.getByRole('button',{name:'Archive habit'}).click()
  await page.getByText('Habit archived from tomorrow.').waitFor()
  console.log('Habit browser workflows passed.')
}finally{await browser.close()}
