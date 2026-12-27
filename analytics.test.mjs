import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const stamp=Date.now()
async function account(prefix){
  const context=await browser.newContext({viewport:{width:390,height:850},timezoneId:'UTC'})
  const username=prefix+stamp
  async function call(action,data,status=200){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),status,JSON.stringify(result))
    return result
  }
  await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:prefix,private:true,bio:''}})
  return {context,call,analytics:(data,status)=>call('analytics',data,status)}
}
try{
  const owner=await account('chartuser')
  const other=await account('chartother')
  const common={operation:'create',target:1,unit:'time',weekdays:[1,2,3,4,5,6,7],timezone:'UTC'}
  const habitId=await owner.call('habits',{...common,name:'Walk',category:'Fitness'})
  await owner.call('habits',{...common,name:'Read',category:'Study'})
  const {today}=await owner.analytics({period:'week'})
  await owner.call('habits',{operation:'checkin',habitId,day:today,amount:1})
  const data=await owner.analytics({period:'week'})
  const fitness=data.categories.find(item=>item.name==='Fitness')
  assert.equal(data.days.length,7)
  assert.deepEqual(data.days.find(item=>item.day===today),{day:today,future:false,planned:2,completed:1,restored:0})
  assert.equal(fitness.current_streak,1)
  assert.equal((await other.analytics({period:'week'})).categories.length,0)
  await other.analytics({period:'week',category:fitness.id},400)
  await owner.analytics({period:'day'},400)

  const page=await owner.context.newPage()
  page.setDefaultTimeout(8000)
  const response=await page.goto(origin+'/analytics')
  assert.match(response.headers()['content-type'],/text\/html/)
  await page.getByRole('heading',{name:'Habit analytics'}).waitFor()
  const chart=page.getByRole('region',{name:'Daily completion'})
  await chart.getByRole('button',{name:/1 of 2 targets/}).click()
  await chart.getByRole('status').getByText(/50%/).waitFor()
  const history=page.getByRole('region',{name:'Streak history'})
  await history.getByText('Current streak',{exact:true}).waitFor()

  await page.getByRole('button',{name:'Monthly',exact:true}).click()
  const monthData=await owner.analytics({period:'month'})
  await page.waitForFunction(count=>document.querySelectorAll('button.analytics-column').length===count,monthData.days.length)
  await page.getByRole('combobox',{name:'Category',exact:true}).selectOption(fitness.id)
  await chart.getByRole('button',{name:/1 of 1 targets/}).click()
  await chart.getByRole('status').getByText(/100%/).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await page.getByRole('button',{name:'Previous analytics period'}).click()
  await history.getByText('No completed streak days in this period.').waitFor()
  await page.getByRole('button',{name:'Next analytics period'}).click()
  await history.getByText('Current streak',{exact:true}).waitFor()

  await page.setViewportSize({width:1280,height:900})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  console.log('Analytics charts, daily drill-down, categories, history, private data and responsive layouts passed.')
}finally{await browser.close()}
