import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
try{
  const context=await browser.newContext({viewport:{width:390,height:850},timezoneId:'UTC'})
  async function call(action,data){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),200,JSON.stringify(result))
    return result
  }
  const username='today'+Date.now()
  const email=username+'@example.test'
  await call('signup',{email,password:'test-password'})
  await call('save',{profile:{username,display_name:'Today tester',private:true,bio:''}})
  const plan=await call('planner',{operation:'list',scope:'daily',timezone:'UTC'})
  await call('planner',{operation:'create',scope:'daily',timezone:'UTC',startsOn:plan.from,title:'Send draft',reminderTime:'00:00'})
  await call('habits',{operation:'create',timezone:'UTC',name:'Read',category:'Study',target:10,unit:'pages',weekdays:[1,2,3,4,5,6,7]})
  await call('challenges',{operation:'create',title:'Daily steps'})
  await call('logout',{})
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(origin)
  await page.locator('[name=email]').fill(email)
  await page.locator('[name=password]').fill('test-password')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.waitForURL('**/today')
  await page.getByRole('heading',{name:'Today',exact:true}).waitFor()
  for(const title of ['Send draft','Read','Daily steps']){
    await page.getByRole('button',{name:'Complete '+title,exact:true}).click()
  }
  await page.getByRole('button',{name:'Undo Send draft',exact:true}).waitFor()
  const challenge=await call('challenges',{operation:'list'})
  assert.equal(challenge.challenges[0].ticked_today,true)
  assert.equal((await call('habits',{operation:'overview'})).habits[0].amount,10)
  const more=page.getByRole('button',{name:/^More/})
  await more.waitFor()
  assert.equal(await page.getByRole('link',{name:'Profile',exact:true}).isVisible(),false)
  await more.click()
  await page.getByRole('link',{name:'Profile',exact:true}).waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewportSize({width:1280,height:850})
  await page.getByRole('link',{name:'Profile',exact:true}).waitFor()
  assert.equal(await more.isVisible(),false)
  console.log('Today login, combined check-ins and mobile More navigation passed.')
}finally{await browser.close()}
