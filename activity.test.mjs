import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome'})
const stamp=Date.now()
async function account(prefix){
  const context=await browser.newContext({viewport:{width:390,height:850}})
  async function call(action,data,status=200){
    const response=await context.request.post(origin+'/api/'+action,{headers:{Origin:origin},data})
    const result=await response.json()
    assert.equal(response.status(),status,JSON.stringify(result))
    return result
  }
  const username=prefix+stamp
  const signup=await call('signup',{email:username+'@example.test',password:'test-password'})
  await call('save',{profile:{username,display_name:prefix,private:true,bio:''}})
  return {id:signup.user.id,context,username,call,act:(operation,data,status)=>call('activity',{operation,...data},status)}
}
try{
  const author=await account('feedauthor'), friend=await account('feedfriend'), stranger=await account('feedother')
  await author.call('friends',{operation:'send',target:friend.id})
  await friend.call('friends',{operation:'accept',target:author.id})
  const habitId=await author.call('habits',{operation:'create',name:'Trail walk',category:'Fitness',target:15,unit:'minutes',weekdays:[1,2,3,4,5,6,7],timezone:'UTC'})
  const {today}=await author.call('habits',{operation:'overview'})
  await author.act('share_habit',{habitId,day:today},400)
  const photo=await sharp({create:{width:80,height:64,channels:3,background:'#9b61ff'}}).webp().toBuffer()
  await author.call('habits',{operation:'checkin',habitId,day:today,amount:15,photo:photo.toString('base64')})

  const page=await author.context.newPage()
  page.setDefaultTimeout(8000)
  page.on('dialog',dialog=>dialog.accept())
  await page.goto(origin+'/habits')
  await page.getByRole('button',{name:'Share check-in'}).click()
  await page.getByRole('textbox',{name:'Caption'}).fill('Trail completed!')
  await page.getByRole('button',{name:'Publish post'}).click()
  await page.waitForURL(/\/feed\/\d+$/)
  const postId=Number(page.url().split('/').at(-1))
  await page.getByText('Trail completed!',{exact:true}).waitFor()
  assert.equal(await friend.act('unread'),1)
  assert.deepEqual(await stranger.act('post',{postId}),[])
  await stranger.act('photo',{postId},400)
  await stranger.act('like',{postId,enabled:true},400)
  await stranger.act('comment',{postId,body:'Forbidden'},400)
  await author.act('share_habit',{habitId,day:today},400)
  const other=await friend.context.newPage()
  other.setDefaultTimeout(7500)
  await other.goto(origin+'/alerts')
  await other.getByText('shared a habit photo.',{exact:false}).waitFor()
  await other.getByRole('link',{name:'View post'}).click()
  const image=other.getByAltText('Shared habit photo')
  await image.waitFor()
  assert(await image.evaluate(img=>img.complete&&img.naturalWidth===80))
  await page.goto(origin+'/alerts')
  await page.getByRole('heading',{name:'Activity alerts'}).waitFor()
  await other.getByRole('button',{name:'Like',exact:true}).click()
  await other.getByRole('button',{name:'Like 1',exact:true}).waitFor()
  await page.getByText('liked your post.',{exact:false}).waitFor()
  await other.getByRole('button',{name:'React 🔥'}).click()
  await other.getByRole('button',{name:'React 🔥'}).and(other.locator('[aria-pressed=true]')).waitFor()
  await other.getByRole('button',{name:'React 🎉'}).click()
  await other.getByRole('button',{name:'React 🎉'}).and(other.locator('[aria-pressed=true]')).waitFor()
  assert.deepEqual((await friend.act('post',{postId}))[0].my_votes.sort(),['like','🎉'].sort())
  await other.getByRole('button',{name:'Comments 0'}).click()
  await other.getByRole('textbox',{name:'Comment',exact:true}).fill('Nice work!')
  await other.getByRole('button',{name:'Post comment'}).click()
  await other.getByText('Nice work!',{exact:true}).waitFor()
  for(const text of ['liked your post.','reacted to your post.','commented on your post.']){
    await page.getByText(text,{exact:false}).waitFor()
  }
  await page.getByRole('button',{name:'Mark all as read'}).click()
  await page.getByText('Alerts marked as read.').waitFor()
  assert.equal(await author.act('unread'),0)
  assert(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

  await page.goto(origin+'/feed/'+postId)
  await page.getByText('Manage post',{exact:true}).click()
  await page.getByRole('button',{name:'Make private'}).click()
  await page.getByText('Only me',{exact:true}).waitFor()
  assert.deepEqual(await friend.act('post',{postId}),[])
  await friend.act('photo',{postId},400)
  await page.getByRole('button',{name:'Share with friends'}).click()
  await page.getByRole('button',{name:'Make private'}).waitFor()
  await author.call('friends',{operation:'block',target:friend.id})
  assert.deepEqual(await friend.act('list'),[])
  assert.deepEqual(await friend.act('alerts'),[])
  await friend.act('comments',{postId},400)
  await page.getByRole('button',{name:'Delete post'}).click()
  await page.getByText('This post is unavailable.').waitFor()
  console.log('Feed browser workflows, photos, reactions, comments, notifications, and privacy passed.')
}finally{await browser.close()}
