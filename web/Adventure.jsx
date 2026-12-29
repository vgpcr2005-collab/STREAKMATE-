import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Mountain,Heart,Gift,Camera,Target,Flame} from 'lucide-react'
import TeddyRoom from './TeddyRoom'
import IslandScene from './IslandScene'
import {celebrate,XP} from './Studio'
import {api} from './api'
import './adventure.css'

export const worldCall=(operation,fields={})=>api('world',{operation,...fields})
const paths=[['world','Island',Mountain],['pet','Pet',Heart],['bonds','Streaks',Flame],['memories','Memories',Camera],['goals','Goals',Target],['arcade','Play',Gift]]
export function AdventureLinks({page}){
 return <nav aria-label="Explore StreakMate" className="sky-nav">{paths.map(([key,name,Icon])=><Link key={key} aria-current={key===page?'page':undefined} to={'/'+key}><Icon size={16}/>{name}</Link>)}</nav>
}
export function useWorldData(op,fields={},version=0){
 const [data,set]=useState(),[error,fail]=useState('')
 const params=JSON.stringify(fields)
 useEffect(()=>{
  let live=true
  set(undefined);fail('')
  worldCall(op,JSON.parse(params)).then(v=>{if(live)set(v)}).catch(e=>{if(live)fail(e.message)})
  return ()=>{live=false}
 },[op,params,version])
 return [data,error,set]
}
export function BondReminder({id}){
 const [alert,set]=useState('')
 useEffect(()=>{
  let live=true
  async function check(){
   if(document.hidden)return
   try{
    const b=await worldCall('bonds')
    const pending=b.friends.filter(p=>p.days&&!p.done)
    const warning=pending.length?(b.done?'Waiting for '+pending.map(p=>p.name).join(', '):'Check in today to keep your shared streak with '+pending.map(p=>p.name).join(', ')):''
    if(live)set(warning)
   }catch{if(live)set('')}
  }
  check()
  const t=setInterval(check,120000)
  window.addEventListener('focus',check)
  window.addEventListener('studio-refresh',check)
  return ()=>{live=false;clearInterval(t);window.removeEventListener('focus',check);window.removeEventListener('studio-refresh',check)}
 },[id])
 return alert?<Link className="sky-warning" to="/bonds"><Flame size={18}/>{alert}</Link>:null
}
function Bonds({list}){
 return <article className="sm-card"><h3>Friendship streaks</h3>
  <p>Both of you need one completed habit on the same calendar date. Keep going for badges at 3, 7 and 30 days.</p>
  {!list.friends.length&&<Link to="/explore">Find a friend to start a streak →</Link>}
  {list.friends.map(p=><div className="sky-friend" key={p.id}>
   <div className="sm-row"><strong>{p.name}</strong><b>🔥 {p.days} days</b></div>
   <p>{p.done?'Both checked in today':list.done?'Waiting for your friend':'Your check-in is pending'} · Best {p.best}</p>
   <div className="sm-actions">
    {[[3,'Spark'],[7,'Duo'],[30,'Soul team']].filter(([n])=>n<=p.best).map(([n,title])=><span className="sky-pill" key={n}>🏅 {title}</span>)}
    <Link to={'/world/'+p.id}>Visit island</Link><Link to={'/messages/'+p.id}>Message</Link>
   </div>
  </div>)}
  <Link to={list.done?'/circle':'/habits'}>{list.done?'Send a nudge':'Check in now'} →</Link>
 </article>
}
const prizes=[1,3,5,8,2,10]
function Wheel({play,busy,balance}){
 const [rotation,turn]=useState(0)
 return <article className="sm-card"><h3>Daily spin</h3>
  <div className="sky-spinner"><div style={{transform:'rotate('+rotation+'deg)'}}>{prizes.map((n,i)=><b key={n} style={{transform:'rotate('+i*60+'deg) translateY(-77px)'}}>{n}</b>)}</div></div>
  <p>One spin per UTC day. Each of the six coin rewards has the same chance. Coins have no cash value.</p>
  <button className="raised accent" disabled={busy||balance.coins<5||balance.used.includes('spin')} onClick={async()=>{
   const v=await play('spin')
   if(v)turn(1440-prizes.indexOf(v.prize)*60)
  }}>{balance.used.includes('spin')?'Spun today':'Spin · 5 coins'}</button></article>
}
export default function Adventure({page,peer,id}){
 const [world,error]=useWorldData('world',peer?{peer}:{})
 const [balance,issue,setBalance]=useWorldData('wallet')
 const [list,failure]=useWorldData('bonds')
 const [changes,change]=useState({}),[notice,say]=useState(''),[busy,wait]=useState(false)
 const w={...world,...changes},pet=page==='pet'
 async function play(kind){
  wait(true);say('')
  try{
   const result=await worldCall('play',{kind})
   setBalance(result)
   if(kind==='food')change(old=>({...old,meals:w.meals+1}))
   if(['scarf','crown'].includes(kind))change(old=>({...old,[kind]:true}))
   window.dispatchEvent(new Event('studio-refresh'))
   say(result.prize?'You received '+result.prize+' coins!':kind==='food'?'Your pet enjoyed a berry!':'Accessory equipped!')
   celebrate()
   return result
  }catch(e){say(e.message)}finally{wait(false)}
 }
 const title={world:peer&&peer!==id?w.name+'’s world':'My world',pet:'Teddy',arcade:'Play & earn',bonds:'Friendship streaks'}
 const league=w.xp>=1500?'Diamond':w.xp>=500?'Gold':w.xp>=100?'Silver':'Bronze'
 const stage=w.days>=14?'Sky guardian':w.days>=3?'Winged bear':'Little cub'
 if(error||issue||failure)return <p role="alert">{error||issue||failure} <Link to="/world">Back</Link></p>
 if(!world||!balance||!list)return <p>Loading…</p>
 if(page==='bonds')return <Bonds list={list}/>
 const spent=k=>balance.used.includes(k)
 if(pet)return <TeddyRoom world={w} balance={balance.coins} notice={notice}>
  {pet&&<article className="sm-card"><h3>{stage} · {w.meals} {w.meals===1?'berry':'berries'} eaten</h3>
   <p>A completed habit grows your pet once each day. Wings unlock at 3 days and golden fur at 14.</p>
   <XP value={Math.min(100,w.days/14*100)}/>
   {[[2,'food','Feed a berry'],[8,'scarf','Ruby scarf'],[15,'crown','Sun crown']].map(([cost,key,name])=>
    <button key={key} disabled={busy||spent(key)||w[key]||balance.coins<cost} onClick={()=>play(key)}>
     {name} · {w[key]?'Equipped':spent(key)?'Fed today':cost+' coins'}</button>)}
  </article>}
 </TeddyRoom>
 return <div className="sm-stack">
  <div className="sm-row"><h2>{title[page]}</h2><Link to="/rewards">{balance.coins} coins</Link></div>
  {page==='world'&&<IslandScene world={w}/>}
  <div className="sm-actions"><span className="sky-pill">{league} · {w.xp} XP</span><span className="sky-pill">{w.days} active days</span><span className="sky-pill">Best streak {w.best}</span></div>
  {notice&&<div role="status" className="sky-toast">{notice}</div>}
  {page==='world'&&<>
   <article className="sm-card"><h3>Island milestones</h3>
    <p>{w.checks} completed habits · {stage}</p>
    <XP value={Math.min(100,w.checks*10)}/>
    <p>Each of the first seven check-ins adds a pine. Cabins appear at 3 and 10 check-ins. A three-day streak builds the lookout tower. Longer streaks bring flowers and taller trees.</p>
    <Link to="/pet">Play with Teddy</Link>
    <Link to={peer?'/world':'/habits'}>{peer?'Return to my island':'Grow my island'} →</Link>
   </article>
   <Bonds list={list}/>
  </>}
  {page==='arcade'&&<>
   <article className="sm-card"><h3>League ladder</h3><p>Bronze 0 · Silver 100 · Gold 500 · Diamond 1,500 XP</p>
    <XP value={Math.min(100,w.xp/15)}/><Link to="/leaderboard">See friends’ rankings →</Link></article>
   <article className="sm-card"><h3>Daily mystery box</h3><p>Collect 2–8 coins once per UTC day.</p>
    <button disabled={busy||spent('box')} onClick={()=>play('box')}>{spent('box')?'Collected today':'🎁 Open mystery box'}</button></article>
   <article className="sm-card"><h3>Weekend mission</h3><p>Check in on Saturday and Sunday. Claim by Sunday midnight UTC.</p>
    <button disabled={busy||spent('mission')||balance.weekend<2} onClick={()=>play('mission')}>{spent('mission')?'Claimed':balance.weekend+' / 2 days · Claim 15 coins'}</button></article>
   <Wheel play={play} busy={busy} balance={balance}/>
  </>}
 </div>
}
