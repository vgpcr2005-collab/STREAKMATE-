import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
try{
  const context=await browser.newContext({viewport:{width:390,height:850},timezoneId:'Asia/Kolkata'})
  await context.addInitScript(()=>{
    window.plannerTestNotifications=[]
    window.Notification=class {
      static permission='default'
      static async requestPermission(){this.permission='granted';return 'granted'}
      constructor(title,options){window.plannerTestNotifications.push({title,...options})}
      close(){}
    }
  })
  async function call(action,data){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),200,JSON.stringify(result))
    return result
  }
  const username='remind'+Date.now()
  await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:'Planner tester',private:true,bio:''}})

  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(origin+'/planner')
  await page.getByRole('button',{name:'Enable browser reminders'}).click()
  await page.getByRole('button',{name:'Turn off browser reminders'}).waitFor()
  await page.getByRole('textbox',{name:'Task',exact:true}).fill('Send the draft')
  await page.getByLabel(/Reminder time/).fill('00:00')
  await page.getByRole('button',{name:'Add task'}).click()
  await page.getByRole('checkbox',{name:'Send the draft'}).waitFor()
  await page.waitForFunction(()=>window.plannerTestNotifications.some(item=>item.title==='Task reminder'&&item.body==='Send the draft'))
  await page.getByRole('button',{name:/^More/}).click()
  await page.getByRole('link',{name:/^Alerts/}).click()
  const daily=page.locator('.friend-card').filter({hasText:'Send the draft'})
  await daily.getByText('Task reminder',{exact:true}).waitFor()
  await daily.getByRole('link',{name:'Open daily task'}).click()
  await page.getByRole('button',{name:'Edit Send the draft'}).click()
  await page.getByRole('button',{name:'Clear reminder'}).click()
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await page.waitForFunction(()=>!document.querySelector('.planner-edit'))
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

  const previous=await call('planner',{operation:'list',scope:'weekly',offset:-1})
  await call('planner',{operation:'create',scope:'weekly',offset:-1,startsOn:previous.from,title:'Practice Spanish',target:3})
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.getByRole('button',{name:/^More/}).click()
  await page.getByRole('link',{name:/^Alerts/}).click()
  await page.getByText('Weekly target pending',{exact:true}).waitFor()
  assert.equal(await page.getByText('Task reminder',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Mark all as read'}).click()
  await page.getByText('Alerts marked as read.').waitFor()
  assert.equal((await call('reminders',{operation:'inbox'})).unread,0)
  await page.getByRole('link',{name:'Open weekly target'}).click()
  await page.getByRole('checkbox',{name:'Practice Spanish'}).waitFor()
  await page.getByRole('button',{name:'This week'}).waitFor()
  await page.getByLabel('Reminder day').selectOption('3')
  await page.getByLabel('Weekly reminder time').fill('19:05')
  await page.getByRole('button',{name:'Save reminder'}).click()
  await page.getByText('Weekly reminder saved.').waitFor()
  await page.reload()
  await page.getByText(/Pending weekly targets are due Wednesday/).waitFor()
  assert.equal(await page.getByLabel('Weekly reminder time').inputValue(),'19:05')
  console.log('Planner reminders, custom schedule, notification links and read state passed.')
}finally{await browser.close()}
