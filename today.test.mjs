import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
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
  await page.getByText('Customize Today').click()
  await page.getByLabel('Interactive island background').check()
  await page.locator('.sky-backdrop canvas').waitFor()
  await page.getByLabel('Interactive island background').uncheck()
  await page.getByText('Customize Today').click()
  const more=page.getByRole('button',{name:/^More/})
  await more.waitFor()
  assert.equal(await page.getByRole('link',{name:'Profile',exact:true}).isVisible(),false)
  await more.click()
  await page.getByRole('link',{name:'Profile',exact:true}).waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.getByRole('link',{name:'Focus',exact:true}).click()
  await page.getByRole('heading',{name:'Weekly report'}).waitFor()
  await page.getByRole('button',{name:'Full screen'}).click()
  await page.getByRole('button',{name:'Exit focus'}).click()
  await page.getByLabel('Personal notes').fill('Private test entry')
  await page.getByRole('button',{name:'Save note'}).click()
  await page.getByText('Saved privately.').waitFor()
  await page.getByRole('button',{name:'Start',exact:true}).click()
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  await page.getByRole('button',{name:'Reset timer'}).click()
  await page.getByRole('link',{name:/Rewards/}).click()
  await page.getByRole('heading',{name:'Weekly trophies'}).waitFor()
  await page.getByRole('button',{name:'gold',exact:true}).click()
  await page.locator('html[data-frame=gold]').waitFor()
  await page.getByRole('button',{name:'Switch theme'}).click()
  await page.locator('html[data-theme=day]').waitFor()
  for(const path of ['focus','circle','today','progress','rewards']){
    const response=await page.goto(origin+'/'+path)
    assert.match(response.headers()['content-type'],/html/,path)
    await page.locator('html[data-theme=day]').waitFor()
    if(path==='focus')await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Private test entry')
    if(path==='circle')await page.getByRole('heading',{name:'Group chat'}).waitFor()
    if(path==='progress')await page.getByRole('progressbar').waitFor()
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
  }
  const summary=await call('habits',{operation:'overview',timezone:'UTC'})
  const {default:sharp}=await import('sharp')
  const photo=(await sharp({create:{width:32,height:32,channels:3,background:'#8555dd'}}).webp().toBuffer()).toString('base64')
  await call('habits',{operation:'checkin',habitId:summary.habits[0].id,day:summary.today,amount:10,photo,timezone:'UTC'})
  for(const path of ['world','pet','bonds','memories','goals','arcade']){
    const response=await page.goto(origin+'/'+path)
    assert.match(response.headers()['content-type'],/html/,path)
    await page.locator('html[data-theme=day]').waitFor()
    await page.locator(path==='pet'?'.bear-room':'.sm-card').first().waitFor()
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
    if(path==='world'||path==='pet'){
      await page.waitForFunction(()=>document.querySelector('canvas')?.width>300)
      await page.locator('canvas').press('ArrowRight')
    }
    if(path==='pet'){
      const button=name=>page.getByRole('button',{name,exact:true})
      assert.equal(await page.getByRole('button').count(),2)
      const stage=page.locator('.bear-stage canvas')
      const rect=await stage.boundingBox()
      await stage.click({delay:740})
      await page.locator('.napping').waitFor()
      await stage.click()
      await page.getByText('Hi, friend!').waitFor()
      await page.mouse.move(rect.x+rect.width*.4,rect.y+rect.height*.4)
      await page.mouse.down()
      await page.mouse.move(rect.x+rect.width*.7,rect.y+rect.height*.4)
      await page.mouse.up()
      await page.getByText('Watch my moves!').waitFor()
      await stage.click({position:{x:rect.width/2,y:rect.height*.68}})
      await page.getByText('Hee hee!').waitFor()
      // Supply a known speech / silence pattern without a hardware microphone.
      await page.evaluate(()=>{
        window.requests=0
        navigator.mediaDevices.getUserMedia=async()=>{
          window.requests++
          const source=new AudioContext(),output=source.createMediaStreamDestination()
          const osc=source.createOscillator(),volume=source.createGain()
          osc.connect(volume);volume.connect(output)
          volume.gain.value=0
          osc.start()
          for(const start of [.5,3.5,6.5]){
            volume.gain.setValueAtTime(.2,source.currentTime+start)
            volume.gain.setValueAtTime(0,source.currentTime+start+.7)
          }
          window.testTrack=output.stream.getAudioTracks()[0]
          return output.stream
        }
      })
      await button('Talk to me').click()
      for(let cycle=0;cycle<2;cycle++){
        await page.locator('.bear-mic.record').waitFor({timeout:12000}).catch(async e=>{console.log(cycle,await page.locator('.bear-room').innerText());throw e})
        await page.locator('.bear-mic.play').waitFor({timeout:16000})
      }
      await page.locator('.bear-mic.record').waitFor()
      assert.equal(await page.evaluate(()=>window.requests),1)
      await button('Turn off microphone').click()
      assert.equal(await page.evaluate(()=>window.testTrack.readyState),'ended')
      await button('Talk to me').waitFor()
      await button('Teddy shop').click()
      await page.getByText(/Feed a berry/).click()
      await page.getByText('Yum!').waitFor()
      await button('Teddy shop').click()
      await page.getByText(/1 berry eaten/).waitFor()
    }
    if(path==='arcade'){
      await page.getByText(/Open mystery box/).click()
      await page.getByText('Collected today').waitFor()
      await page.getByText(/Spin .*5 coins/).click()
      await page.getByText('Spun today').waitFor()
    }
    if(path==='memories'){
      await page.locator('.sky-photo').scrollIntoViewIfNeeded()
      await page.getByRole('button',{name:'Before',exact:true}).click()
      await page.getByRole('button',{name:'After',exact:true}).click()
      assert.equal(await page.locator('.sky-grid img').count(),3)
      const download=page.waitForEvent('download')
      await page.getByText('Download story').click()
      assert.match((await download).suggestedFilename(),/png$/)
    }
    if(path==='goals'){
      await page.getByPlaceholder('My daily commitment').fill('Walk')
      await page.getByRole('button',{name:'Save',exact:true}).click()
      await page.getByText('Tick today').click()
      await page.getByText('1 / 30 days complete',{exact:false}).waitFor()
      await page.getByRole('button',{name:'Future letter'}).click()
      await page.getByLabel('Letter',{exact:true}).fill('Read later')
      await page.locator('input[type=date]').fill('2099-01-01')
      await page.getByRole('button',{name:'Seal letter'}).click()
      await page.getByText('Sealed until 2099-01-01').waitFor()
      await page.getByRole('button',{name:'Fitness log'}).click()
      await page.getByLabel('Weight (kg)').fill('65.5')
      await page.getByLabel('Exercise minutes').fill('30')
      await page.getByRole('button',{name:'Save',exact:true}).click()
      await page.getByText(/65.5 kg/).waitFor()
    }
  }
  await page.setViewportSize({width:1280,height:850})
  await page.getByRole('link',{name:'Profile',exact:true}).waitFor()
  assert.equal(await more.isVisible(),false)
  console.log('Dashboard, mobile layout, Teddy gestures, simulated voice playback, shop and goals passed.')
}finally{await browser.close()}
