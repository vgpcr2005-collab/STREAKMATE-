import express from 'express'
import {PGlite} from '@electric-sql/pglite'
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {readFileSync,mkdirSync} from 'node:fs'
import sharp from 'sharp'
import {createServer,loadEnv} from 'vite'
const staging=process.argv.includes('--staging')
const mode=staging?'staging':'development'
const port=staging?5174:5173
const app=express(), env=loadEnv(mode,process.cwd(),'')
if(staging&&(!env.VITE_SUPABASE_URL||!env.VITE_SUPABASE_ANON_KEY)){
 throw Error('Set the Supabase URL and public key in .env.staging.local.')
}
const origin='http://127.0.0.1:'+port
const token=()=>randomBytes(32).toString('hex')
const digest=x=>createHash('sha256').update(x).digest('hex')
const sessionHash=req=>digest(req.headers.cookie?.match(/(?:^|; )sm=([a-f0-9]+)/)?.[1]||'')
const derive=(password,salt)=>promisify(scrypt)(password,salt,64,{N:32768,maxmem:67108864})
if(!env.VITE_SUPABASE_URL){
 mkdirSync('.local',{recursive:true})
 const db=new PGlite('.local/data')
 await db.exec(`create schema if not exists auth;
 create table if not exists auth.users(id uuid primary key default gen_random_uuid(),email text unique,salt text,key text,reset text,expires timestamptz);
 create table if not exists sessions(hash text primary key,uid uuid references auth.users,expires timestamptz default now()+interval '7 days');
 create table if not exists photos(uid uuid primary key references auth.users,photo text);`+
 readFileSync('profiles.sql','utf8').split('alter table')[0].replace('default auth.uid()',''))
 await db.exec(`do $$ begin
   if not exists (select from pg_roles where rolname='authenticated') then create role authenticated; end if;
   if not exists (select from pg_roles where rolname='anon') then create role anon; end if;
 end $$;
 create or replace function auth.uid() returns uuid language sql stable as
 $$ select nullif(current_setting('streakmate.user_id',true),'')::uuid $$;
 create schema if not exists storage;
 create table if not exists storage.objects(bucket_id text,name text);
 `+readFileSync('friends.sql','utf8'))
 await db.exec(readFileSync('chat.sql','utf8'))
 await db.exec(readFileSync('habits.sql','utf8'))
 await db.exec(readFileSync('activity.sql','utf8'))
 await db.exec(readFileSync('progress.sql','utf8'))
 await db.exec(readFileSync('challenges.sql','utf8'))
 await db.exec(readFileSync('analytics.sql','utf8'))
 await db.exec(readFileSync('planner.sql','utf8'))
 await db.exec(readFileSync('planner-reminders.sql','utf8'))
 await db.exec(readFileSync('studio.sql','utf8'))
 await db.exec(readFileSync('world.sql','utf8'))
 const one=async(sql,...params)=>(await db.query(sql,params)).rows[0]
 const accountFor=hash=>one('select id,email from auth.users join sessions on uid=id where hash=$1 and sessions.expires>now()',hash)
 const streams=new Set()
 const notify=(sender,peer)=>{
   for(const stream of streams){
     if(stream.user===sender||stream.user===peer)stream.response.write('data: refresh\n\n')
   }
 }
 app.get('/api/chat-events',async(req,res,next)=>{
   try{
     const hash=sessionHash(req)
     const user=await accountFor(hash)
     if(!user)return res.sendStatus(401)
     res.set({'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'})
     res.flushHeaders()
     const stream={response:res,user:user.id,hash}
     streams.add(stream)
     res.write('data: refresh\n\n')
     const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000)
     const reconnect=setTimeout(()=>res.end(),60000)
     res.on('close',()=>{
       clearInterval(heartbeat)
       clearTimeout(reconnect)
       streams.delete(stream)
     })
   }catch(error){next(error)}
 })
 let attempts=0
 setInterval(()=>attempts=0,60000).unref()
 app.use('/api',express.json({limit:'7mb'}))
 app.post('/api/:action',async(req,res)=>{
 res.set('Cache-Control','no-store')
 try{
 if(req.headers.origin!==origin||!req.is('application/json'))return res.sendStatus(403)
 const {action}=req.params,{email,password,code,profile,photo}=req.body
 const hash=sessionHash(req)
 let user=await accountFor(hash)
 const fail=message=>res.status(400).json({message})
 if(['signup','login','forgot','reset'].includes(action)){
 if(++attempts>30)return fail('Try again in a minute.')
 if(action!=='reset'&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return fail('Enter a valid email.')
 if(action==='forgot'){
 const secret=token()
 if(await one("update auth.users set reset=$1,expires=now()+interval '15 minutes' where email=$2 returning id",digest(secret),email))
 console.log('Local recovery link for',email,origin+'/reset#'+secret)
 return res.json({})
 }
 if(typeof password!=='string'||password.length<8||password.length>128)return fail('Use 8–128 characters.')
 const account=await one('select * from auth.users where email=$1',email||'')
 const salt=action==='login'&&account?account.salt:token(),key=await derive(password,salt)
 if(action==='reset'){
 await db.transaction(async tx=>{
 const a=(await tx.query("update auth.users set salt=$1,key=$2,reset=null where reset=$3 and expires>now() returning id",[salt,key.toString('hex'),digest(code)])).rows[0]
 if(!a)throw Error('expired')
 await tx.query('delete from sessions where uid=$1',[a.id])
 })
 return res.json({})
 }
 if(action==='signup')user=await one('insert into auth.users(email,salt,key) values($1,$2,$3) returning id,email',email,salt,key.toString('hex'))
 else{
 if(!account||!timingSafeEqual(key,Buffer.from(account.key,'hex')))return fail('Incorrect email or password.')
 user={id:account.id,email}
 }
 const sid=token()
 await one('insert into sessions(hash,uid) values($1,$2)',digest(sid),user.id)
 res.cookie('sm',sid,{httpOnly:true,sameSite:'strict',maxAge:604800000})
 }
 if(action==='logout'){
 await one('delete from sessions where hash=$1',hash)
 for(const stream of streams)if(stream.hash===hash)stream.response.end()
 res.clearCookie('sm')
 return res.json({})
 }
 if(action==='analytics'){
   if(!user)return res.status(401).json({message:'Sign in to view analytics.'})
   try{
     const data=await db.transaction(async tx=>{
       await tx.query("select set_config('streakmate.user_id',$1,true)",[user.id])
       const {rows:[result]}=await tx.query('select public.analytics_action($1::jsonb) as data',[JSON.stringify(req.body)])
       return result.data
     })
     return res.json(data)
   }catch(error){
     return fail(error.code==='P0001'?error.message:'Could not load analytics. Try again.')
   }
 }
 if(['world','studio','chat','habits','activity','progress','challenges','planner','reminders'].includes(action)){
 if(!user)return res.status(401).json({message:'Sign in to continue.'})
 const {operation,...payload}=req.body
 try{
   if(['send','checkin','tick'].includes(operation)&&payload.photo!=null){
     if(typeof payload.photo!=='string'||payload.photo.length>600000)throw Error('Invalid image size')
     const image=sharp(Buffer.from(payload.photo,'base64'),{limitInputPixels:16000000})
     payload.photo=(await image.rotate().resize(1024,1024,{fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer()).toString('base64')
   }
   const data=await db.transaction(async tx=>{
     await tx.query("select set_config('streakmate.user_id',$1,true)",[user.id])
     const statement={
       world:'select public.world_action($1,$2::jsonb) as data',
       studio:'select public.studio_action($1,$2::jsonb) as data',
       chat:'select public.chat_action($1,$2::jsonb) as data',
       habits:'select public.habit_action($1,$2::jsonb) as data',
       activity:'select public.activity_action($1,$2::jsonb) as data',
       progress:'select public.progress_action($1,$2::jsonb) as data',
       challenges:'select public.challenge_action($1,$2::jsonb) as data',
       planner:'select public.planner_action($1,$2::jsonb) as data',
       reminders:'select public.reminder_action($1,$2::jsonb) as data'
     }[action]
     const result=await tx.query(statement,[operation,JSON.stringify(payload)])
     return result.rows[0].data
   })
   if(action==='studio'&&operation==='nudge')notify(user.id,payload.peer)
   if(action==='chat'&&data&&['send','read','delete'].includes(operation))notify(user.id,payload.peer)
   if((action==='activity'||action==='challenges')&&data?.recipients?.length){
     const recipients=new Set(data.recipients)
     for(const stream of streams){
       if(recipients.has(stream.user))stream.response.write('data: refresh\n\n')
     }
   }
   return res.json(data)
 }catch(error){
   return fail(error.code==='P0001'?error.message:'Could not complete this action. Try again.')
 }
 }
 if(action==='friends'){
 if(!user)return res.status(401).json({message:'Sign in to manage friends.'})
 const {operation,target=null,term=''}=req.body
 try{
 const result=await db.transaction(async tx=>{
   await tx.query("select set_config('streakmate.user_id',$1,true)",[user.id])
   const {rows:[{data}]}=await tx.query('select public.friend_action($1,$2,$3) as data',[operation,target,term])
   if(operation==='member'&&data[0]?.visible){
     const photo=await tx.query('select photo from photos where uid=$1',[data[0].id])
     data[0].photo=photo.rows[0]?.photo
   }
   return data
 })
 if(['accept','remove','block','unblock'].includes(operation))notify(user.id,target)
 return res.json(result)
 }catch(error){
 return fail(error.code==='P0001'?error.message:'Could not complete the friends action.')
 }
 }
 if(!user)return res.json({})
 const id=user.id
 if(action==='save'){
 const {username,display_name,bio,private:privacy}=profile
 let image
 if(photo){
 const bytes=Buffer.from(photo.split(',')[1],'base64')
 if(bytes.length>5242880)throw Error()
 image='data:image/webp;base64,'+(await sharp(bytes,{limitInputPixels:16000000}).rotate().resize(400,400).webp().toBuffer()).toString('base64')
 }
 await db.transaction(async tx=>{
 await tx.query('insert into profiles(id,username,display_name,bio,private) values($1,$2,$3,$4,$5) on conflict(id) do update set username=$2,display_name=$3,bio=$4,private=$5',[id,username,display_name,bio,privacy])
 if(image)await tx.query('insert into photos values($1,$2) on conflict(uid) do update set photo=$2',[id,image])
 })
 }
 res.json({user,profile:await one('select * from profiles where id=$1',id),photo:(await one('select photo from photos where uid=$1',id))?.photo})
 }catch(e){res.status(400).json({message:e.code==='23505'?'That email or username is taken.':e.message==='expired'?'This link is invalid or expired.':'Check your details and try again.'})}
 })
}
const vite=await createServer({mode,root:'web',envDir:process.cwd(),cacheDir:'../node_modules/.vite/'+mode,
 server:{middlewareMode:true,host:'127.0.0.1',hmr:{port:staging?24679:24678},fs:{allow:['.','../node_modules']}}})
app.use(vite.middlewares)
app.listen(port,'127.0.0.1',()=>console.log(origin))
