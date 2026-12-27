import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const suffix=Date.now()
async function account(label){
  const context=await browser.newContext({viewport:{width:390,height:850}})
  const username=label+suffix
  async function call(action,body){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data:body})
    return {status:response.status(),data:await response.json()}
  }
  const signup=await call('signup',{email:username+'@example.test',password:'tester-password'})
  assert.equal(signup.status,200)
  const saved=await call('save',{profile:{username,display_name:label,bio:label+' private bio',private:true}})
  assert.equal(saved.status,200)
  return {
    id:signup.data.user.id, username, context,
    async action(operation,target,term,expected=200){
      const result=await call('friends',{operation,target,term})
      assert.equal(result.status,expected,JSON.stringify(result.data))
      return result.data
    }
  }
}
try{
  const alice=await account('alice'), bob=await account('bob'), cara=await account('cara')
  const page=await alice.context.newPage()
  page.setDefaultTimeout(8000)
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.goto(origin+'/explore')
  await page.getByRole('textbox',{name:'Username or member ID'}).fill(bob.username)
  await button('Search members').click()
  await page.getByRole('link',{name:bob.username,exact:true}).click()
  await page.getByText('Profile details are shared with friends.').waitFor()
  await button('Add friend').click()
  await button('Cancel request').waitFor()
  assert.equal((await bob.action('summary')).pending,1)
  await alice.action('accept',bob.id,undefined,400)
  await bob.action('send',alice.id,undefined,400)
  assert.equal((await bob.action('alerts'))[0].kind,'request')
  await bob.action('reject',alice.id)
  await alice.action('send',bob.id)
  await alice.action('cancel',bob.id)
  assert.equal((await bob.action('requests')).length,0)
  await alice.action('send',bob.id)
  const bobPage=await bob.context.newPage()
  await bobPage.goto(origin+'/requests')
  await bobPage.getByRole('button',{name:'Accept',exact:true}).click()
  await bobPage.getByText('Friend added.').waitFor()
  assert.equal((await alice.action('alerts'))[0].kind,'accepted')
  await alice.action('seen')
  assert.equal((await alice.action('summary')).unread,0)
  await page.getByRole('button',{name:/^More/}).click()
  await page.getByRole('link',{name:'Friends',exact:true}).click()
  const friendsDocument=await page.reload()
  assert.match(friendsDocument.headers()['content-type'],/text\/html/)
  await page.getByRole('heading',{name:'Your friends'}).waitFor()
  await page.getByRole('link',{name:'bob',exact:true}).click()
  await page.getByText('bob private bio').waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await cara.action('send',alice.id)
  await alice.action('accept',cara.id)
  await cara.action('send',bob.id)
  await bob.action('accept',cara.id)
  assert.equal((await alice.action('friends')).find(person=>person.id===bob.id).mutual,1)
  await alice.action('remove',bob.id)
  assert.equal((await alice.action('member',bob.id))[0].bio,null)
  await bob.action('block',alice.id)
  assert.deepEqual(await alice.action('search',null,bob.id),[])
  assert.deepEqual(await alice.action('member',bob.id),[])
  await alice.action('send',bob.id,undefined,400)
  assert.equal((await bob.action('blocked'))[0].id,alice.id)
  await bob.action('unblock',alice.id)
  assert.equal((await alice.action('search',null,bob.id))[0].id,bob.id)
  console.log('Phase 2 browser and API workflows passed.')
}finally{await browser.close()}
