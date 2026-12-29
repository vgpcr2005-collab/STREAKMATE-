import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const db=new PGlite()
const sql=f=>readFileSync(f+'.sql','utf8')
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
 create schema storage; create table storage.objects(bucket_id text,name text);`+sql('profiles').split('alter table')[0])
 for(const f of ['friends','chat','habits','activity','progress','studio','studio','world','world'])await db.exec(sql(f))
 const ids=[]
 for(const name of ['one','two','three','four']){
  const id=(await db.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id
  ids.push(id)
  await db.query('insert into profiles(id,username,display_name) values ($1,$2,$2)',[id,name])
 }
 const [a,b,c,d]=ids
 const as=id=>db.query("select set_config('test.uid',$1,false)",[id])
 const call=async(op,p={})=>(await db.query('select studio_action($1,$2) as data',[op,p])).rows[0].data
 await as(a)
 assert.equal((await call('visit')).bonus,5)
 assert.equal((await call('visit')).coins,5)
 await call('presence',{visible:true})
 await call('beat')
 await call('style',{theme:'day',frame:'gold'})
 await assert.rejects(call('style',{theme:'rose',frame:'aura'}),/locked/)
 const day='2026-01-01'
 await call('note',{day,body:'private'})
 assert.equal(await call('journal',{day}),'private')
 await call('story',{body:'hello'})
 for(const [x,y] of [[a,b],[b,c],[a,c]])await db.query('insert into friendships values(least($1::uuid,$2::uuid),greatest($1,$2),$1,true)',[x,y])
 const world=async(operation,p={})=>(await db.query('select world_action($1,$2) data',[operation,p])).rows[0].data
 assert.equal((await world('wallet')).coins,5)
 assert.equal((await world('play',{kind:'food'})).coins,3)
 await assert.rejects(world('play',{kind:'food'}),/Already/)
 await assert.rejects(world('play',{kind:'spin'}),/Earn more/)
 await world('play',{kind:'box'})
 await assert.rejects(world('play',{kind:'box'}),/Already/)
 assert.equal((await world('world',{peer:b})).days,0)
 assert.equal((await world('bonds')).friends.length,2)
 await assert.rejects(world('world',{peer:d}),/friends/)
 assert.equal((await world('memories')).photos.length,0)
 const letter=await world('add',{kind:'letter',title:'test letter',due:'2099-01-01'})
 assert.equal(letter.items[0].title,null)
 const goal=(await world('add',{kind:'challenge',title:'Walk daily',length:30})).items.find(x=>x.kind==='challenge')
 await world('tick',{id:goal.id})
 assert.equal((await world('tick',{id:goal.id})).items.find(x=>x.id===goal.id).ticks.length,1)
 for(const owner of [a,b]){
  await db.query("insert into xp_transactions(owner,award,source_key,earned_on,points) select $1,'habit','test'||i,(now() at time zone 'UTC')::date-i,10 from generate_series(1,3) i",[owner])
 }
 const bond=async()=>(await world('bonds')).friends.find(f=>f.id===b)
 assert.equal((await bond()).days,3)
 assert.equal((await bond()).done,false)
 for(const owner of [a,b])await db.query("insert into xp_transactions(owner,award,source_key,earned_on,points) values($1,'habit','today',(now() at time zone 'UTC')::date,10)",[owner])
 assert.equal((await bond()).days,4)
 assert.equal((await bond()).done,true)
 assert.equal((await world('world',{peer:b})).best,4)
 await db.query("insert into studio_visits select $1,current_date-i from generate_series(2,8) i",[a])
 await world('play',{kind:'crown'})
 await assert.rejects(world('play',{kind:'crown'}),/owned/)
 assert.equal((await world('world')).crown,true)
 const room=await call('room',{body:'Test',members:[b,c]})
 await call('post',{room,body:'hello'})
 await call('nudge',{peer:b})
 await assert.rejects(call('nudge',{peer:b}),/Already/)
 await as(b)
 assert.equal((await world('goals')).items.length,0)
 assert.equal((await call('lines',{room}))[0].body,'hello')
 assert.equal((await call('circle')).stories.length,1)
 assert.equal(await call('journal',{day}),'')
 await as(d)
 assert.equal((await call('circle')).stories.length,0)
 await assert.rejects(call('lines',{room}),/unavailable/)
 await assert.rejects(call('nudge',{peer:b}),/Friends only/)
 await db.exec("update studio_stories set created=now()-interval '24 hours';delete from friendships")
 await as(a)
 assert.equal((await call('circle')).stories.length,0)
 await assert.rejects(call('lines',{room}),/paused/)
 await assert.rejects(world('world',{peer:b}),/friends/)
 assert.equal((await world('bonds')).friends.length,0)
 console.log('Studio checks passed')
}catch(e){console.error(e.message,e.where);process.exitCode=1}finally{await db.close()}
