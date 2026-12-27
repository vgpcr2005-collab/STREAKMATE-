import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const stamp=Date.now()
async function account(label){
  const context=await browser.newContext({viewport:{width:390,height:850},timezoneId:'UTC'})
  const username=label.toLowerCase()+stamp
  async function call(action,data,status=200){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),status,JSON.stringify(result))
    return result
  }
  const signup=await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:label,private:true,bio:''}})
  return {id:signup.user.id,context,call,progress:(operation,payload={})=>call('progress',{operation,...payload})}
}

async function complete(account,name,category,day){
  const habitId=await account.call('habits',{operation:'create',name,category,target:1,unit:'time',weekdays:[1,2,3,4,5,6,7],timezone:'UTC'})
  const checkin={operation:'checkin',day,habitId}
  await account.call('habits',{...checkin,amount:1})
  return checkin
}

try{
  const owner=await account('XpAlice'), friend=await account('XpBob'), other=await account('XpCara')
  await owner.call('friends',{operation:'send',target:friend.id})
  await friend.call('friends',{operation:'accept',target:owner.id})
  const {today}=await owner.call('habits',{operation:'overview',timezone:'UTC'})
  assert.equal((await owner.progress('summary')).xp,0)
  const entries=[]
  for(let index=0;index<6;index++)entries.push(await complete(owner,'Habit '+index,index<4?'Fitness':'Study',today))
  await complete(friend,'Read','Study',today)
  await complete(other,'Ride','Fitness',today)
  await owner.call('habits',{...entries[0],amount:1})
  assert.equal((await owner.progress('summary')).xp,50)
  await owner.call('habits',{...entries[0],amount:0})
  await owner.call('habits',{...entries[1],amount:0})
  const summary=await owner.progress('summary')
  assert.equal(summary.xp,40)
  assert.equal(summary.badges.first_checkin,true)
  assert.equal(summary.badges.ten_checkins,false)
  const board=await owner.progress('leaderboard',{period:'week'})
  assert.deepEqual(board.rows.map(row=>[row.id,row.xp,row.rank]),[[owner.id,40,1],[friend.id,10,2]])

  const page=await owner.context.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(origin+'/profile')
  await page.getByRole('link',{name:/Level 1 .*40 XP/}).click()
  await page.getByRole('heading',{name:'Achievement badges'}).waitFor()
  assert.equal(await page.getByRole('article').filter({hasText:'First Check-In'}).getByText('Earned',{exact:true}).count(),1)
  await page.getByRole('link',{name:'Leaderboard',exact:true}).click()
  await page.getByRole('heading',{name:'Friends leaderboard'}).waitFor()
  const scores=page.getByRole('list',{name:'Rankings'})
  await scores.getByText('40 XP',{exact:true}).waitFor()
  assert.equal(await scores.getByText('XpCara',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Monthly',exact:true}).click()
  await scores.getByText('40 XP',{exact:true}).waitFor()
  await page.getByRole('combobox',{name:'Category'}).selectOption('fitness')
  await scores.getByText('20 XP',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Previous period'}).click()
  await page.getByText('No XP earned for this selection yet.').waitFor()
  await page.getByRole('button',{name:'Next period'}).click()
  await scores.getByText('20 XP',{exact:true}).waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await friend.call('friends',{operation:'block',target:owner.id})
  assert.deepEqual((await owner.progress('leaderboard',{period:'all'})).rows.map(row=>row.id),[owner.id])
  console.log('XP, badges, ranking periods, categories, daily cap and friend scope passed in Chrome.')
}finally{await browser.close()}
