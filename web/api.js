import {createClient} from '@supabase/supabase-js'
const url=import.meta.env.VITE_SUPABASE_URL
export const cloud=url&&createClient(url,import.meta.env.VITE_SUPABASE_ANON_KEY)
function check({data,error}){if(error)throw Error(error.code==='23505'?'Username already taken.':error.message);return data}
export async function api(action,input={}){
 const result=await request(action,input)
 if(action==='habits'&&['checkin','restore','create','archive'].includes(input.operation)){
   window.dispatchEvent(new Event('studio-refresh'))
 }
 return result
}
async function request(action,input){
 if(!cloud){
 const r=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})
 const data=await r.json()
 if(!r.ok)throw Error(data.message)
 return data
 }
 const {auth,storage}=cloud,{email,password,profile,photo}=input
 if(action==='google')return check(await auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin}}))
 if(action==='forgot')return check(await auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/reset'}))
 if(action==='reset'){check(await auth.updateUser({password}));action='logout'}
 if(action==='logout'){check(await auth.signOut());return {}}
 if(action==='signup'&&!check(await auth.signUp({email,password})).session)return {verify:true}
 if(action==='login')check(await auth.signInWithPassword({email,password}))
 const session=check(await auth.getSession()).session
 if(!session)return {}
 const user=session.user,id=user.id,bucket=storage.from('avatars')
 if(action==='analytics')return check(await cloud.rpc('analytics_action',{payload:input}))
 if(['world','studio','chat','habits','activity','progress','challenges','planner','reminders'].includes(action)){
   const {operation,...payload}=input
   const name={world:'world_action',studio:'studio_action',chat:'chat_action',habits:'habit_action',activity:'activity_action',progress:'progress_action',
     challenges:'challenge_action',planner:'planner_action',reminders:'reminder_action'}[action]
   return check(await cloud.rpc(name,{operation,payload}))
 }
 if(action==='friends'){
 const data=check(await cloud.rpc('friend_action',{
   operation:input.operation,target_id:input.target??null,term:input.term??''
 }))
 if(input.operation==='member'&&data[0]?.avatar){
   const result=await bucket.download(data[0].avatar)
   if(!result.error)data[0].photo=URL.createObjectURL(result.data)
 }
 return data
 }
 if(action==='save'){
 const row={id,username:profile.username,bio:profile.bio,display_name:profile.display_name,private:profile.private}
 if(photo){
 row.avatar=id+'/profile.webp'
 check(await bucket.upload(row.avatar,await (await fetch(photo)).blob(),{upsert:true,contentType:'image/webp'}))
 }
 check(await cloud.from('profiles').upsert(row))
 }
 const p=check(await cloud.from('profiles').select().eq('id',id).maybeSingle())
 return {user,profile:p,photo:p?.avatar?URL.createObjectURL(check(await bucket.download(p.avatar))):null}
}
export async function portrait(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880)throw Error('Choose a JPG, PNG or WebP under 5 MB.')
 const bitmap=await createImageBitmap(file)
 const {width:w,height:h}=bitmap,s=Math.min(w,h)
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=400
 canvas.getContext('2d').drawImage(bitmap,(w-s)/2,(h-s)/2,s,s,0,0,400,400)
 bitmap.close()
 return canvas.toDataURL('image/webp',.92)
}
