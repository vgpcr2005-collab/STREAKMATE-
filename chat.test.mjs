import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const suffix=Date.now()
async function account(name){
  const context=await browser.newContext({viewport:{width:390,height:850}})
  async function call(action,data,status=200){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),status,JSON.stringify(result))
    return result
  }
  const username=name.toLowerCase()+suffix
  const signup=await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:name,bio:'',private:true}})
  return {context,call,id:signup.user.id}
}
try{
  const alice=await account('ChatAlice'), bob=await account('ChatBob'), cara=await account('ChatCara')
  await alice.call('friends',{operation:'send',target:bob.id})
  await bob.call('friends',{operation:'accept',target:alice.id})
  await cara.call('chat',{operation:'send',peer:bob.id,clientId:randomUUID(),body:'Denied'},400)

  const sender=await alice.context.newPage()
  const receiver=await bob.context.newPage()
  for(const page of [sender,receiver])page.setDefaultTimeout(6500)
  const events=receiver.waitForResponse(response=>response.url().endsWith('/api/chat-events')&&response.ok())
  await receiver.goto(origin+'/messages')
  await events
  await receiver.getByText('ChatAlice',{exact:true}).waitFor()
  await sender.goto(origin+'/messages/'+bob.id)
  await sender.getByRole('textbox',{name:'Message',exact:true}).fill('See you on the trail 🔥')
  await sender.getByRole('button',{name:'Send message'}).click()
  await sender.getByText('Sent',{exact:true}).waitFor()
  await receiver.getByLabel('1 unread',{exact:true}).waitFor()
  assert.equal(await bob.call('chat',{operation:'unread'}),1)
  await receiver.bringToFront()
  await receiver.getByRole('link',{name:/ChatAlice/}).click()
  await receiver.getByText('See you on the trail 🔥',{exact:true}).waitFor()
  await sender.getByText('Read',{exact:true}).waitFor()
  const photo=await sharp({create:{width:32,height:30,channels:3,background:'#854aff'}}).png().toBuffer()
  await receiver.locator('input[type=file]').setInputFiles({name:'trail.png',mimeType:'image/png',buffer:photo})
  await receiver.getByAltText('Photo ready to send').waitFor()
  await receiver.getByRole('button',{name:'Send message'}).click()
  const shared=sender.getByAltText('Shared photo')
  await shared.waitFor()
  assert(await shared.evaluate(img=>img.complete&&img.naturalWidth>0))
  const messages=await alice.call('chat',{operation:'thread',peer:bob.id})
  const photoId=messages.find(message=>message.has_photo).id
  await cara.call('chat',{operation:'photo',peer:bob.id,cursor:photoId},400)
  await cara.call('chat',{operation:'thread',peer:bob.id},400)
  await alice.call('chat',{operation:'report',peer:bob.id,cursor:photoId})
  await alice.call('chat',{operation:'delete',peer:bob.id,cursor:photoId},400)
  await bob.call('chat',{operation:'delete',peer:alice.id,cursor:photoId})
  await sender.getByText('Message deleted',{exact:true}).waitFor()
  const retry={operation:'send',peer:bob.id,body:'One copy',clientId:randomUUID()}
  assert.equal(await alice.call('chat',retry),await alice.call('chat',retry))
  assert(await sender.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await bob.call('friends',{operation:'block',target:alice.id})
  await sender.getByRole('heading',{name:'Conversation unavailable'}).waitFor()
  await alice.call('chat',{operation:'thread',peer:bob.id},400)
  console.log('Phase 3 browser and API workflows passed.')
}finally{await browser.close()}
