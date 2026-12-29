import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Mountain,Maximize,Minimize,Coins,Flame,Timer,Users,Trophy,Sun,Moon,Play,Pause,RotateCcw} from 'lucide-react'
import {api} from './api'
import './studio.css'

const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone
const studio=(operation,fields={})=>api('studio',{operation,...fields})
const localDay=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const quotes=[
 'Small steps count, especially on busy days.',
 'Make the next five minutes yours.',
 'A little progress today makes tomorrow easier.',
 'One check-in is a fresh start.',
 'Pick one thing and give it your full attention.',
 'Keep the promise you made to yourself.',
 'Give yourself credit for showing up.'
]
export function celebrate(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const burst=document.createElement('div')
 burst.className='sm-burst'
 burst.setAttribute('aria-hidden','true')
 document.body.append(burst)
 for(let i=0;i<38;i++){
  const chip=document.createElement('i')
  burst.append(chip)
  chip.style.background=['#ffc879','#c69cff','#69e7cb','#fc779e'][i%4]
  const x=Math.random()*84-42,y=Math.random()*40+12
  chip.animate([{transform:'translate(0,0)'},{transform:'translate('+x*.7+'vw,-'+y+'vh) rotate(240deg)',offset:.45},
    {transform:'translate('+x+'vw,45vh) rotate(690deg)',opacity:0}],{duration:1100+Math.random()*450,fill:'forwards'})
 }
 setTimeout(()=>burst.remove(),1650)
}
export function useStudio(id){
 const [wallet,setWallet]=useState(null),[error,setError]=useState('')
 const [timer,setTimer]=useState(null),[now,setNow]=useState(Date.now())
 const key='sm-focus-'+id
 useEffect(()=>{
  setWallet(null);setError('');setTimer(null)
  if(!id)return
  try{setTimer(JSON.parse(localStorage.getItem(key)))}catch{}
  let active=true
  const visit=()=>studio('visit').then(async data=>({...data,earned:data.coins,...await api('world',{operation:'wallet'})})).then(data=>{if(active){setWallet(data);setError('')}}).catch(e=>{if(active)setError(e.message)})
  visit()
  const refresh=visit
  window.addEventListener('studio-refresh',refresh)
  let day=new Date().toISOString().slice(0,10)
  const beat=setInterval(()=>{
   if(document.hidden)return
   const current=new Date().toISOString().slice(0,10)
   if(day!==current){day=current;visit()}
   else studio('beat').catch(()=>{})
  },40000)
  window.addEventListener('focus',visit)
  return ()=>{active=false;clearInterval(beat);window.removeEventListener('studio-refresh',refresh);window.removeEventListener('focus',visit)}
 },[id])
 useEffect(()=>{
  document.documentElement.dataset.theme=wallet?.theme||'night'
  document.documentElement.dataset.frame=wallet?.frame||'plain'
 },[wallet])
 function change(next){
  setNow(Date.now());setTimer(next)
  if(next)localStorage.setItem(key,JSON.stringify(next))
  else localStorage.removeItem(key)
 }
 const seconds=timer?.end?Math.max(0,Math.ceil((timer.end-now)/1000)):timer?.left??1500
 useEffect(()=>{
  if(!timer?.end)return
  const tick=setInterval(()=>setNow(Date.now()),500)
  return ()=>clearInterval(tick)
 },[timer])
 useEffect(()=>{
  if(timer?.end&&seconds===0){change({...timer,left:0,end:null});celebrate()}
 },[seconds,timer])
 async function update(operation,input){
  try{const settings=await studio(operation,input);setWallet(old=>({...settings,earned:settings.coins,coins:old?.coins??settings.coins}));setError('')}catch(e){setError(e.message)}
 }
 const clock=[Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,'0')).join(':')
 return {wallet,error,update,timer,change,seconds,clock}
}
export function StudioBar({state}){
 const {wallet:w,timer,clock,seconds,update}=state
 return <div className="sm-bar">
  <Link to="/world"><Mountain size={16}/>World</Link>
  <Link to="/focus"><Timer size={16}/>{timer&&(timer.end||seconds!==timer.duration)?seconds?clock:'Session complete':'Focus'}</Link>
  <Link to="/circle"><Users size={16}/>Circle</Link>
  <Link to="/rewards"><Coins size={16}/>{w?'Rewards \u00b7 '+w.coins:'Rewards'}</Link>
  {w&&<button title="Switch theme" aria-label="Switch theme" onClick={()=>update('style',{frame:w.frame,theme:w.theme==='day'?'night':'day'})}>{w.theme==='day'?<Moon size={16}/>:<Sun size={16}/>}</button>}
 </div>
}
export function Fire({days=0}){
 const [spin,setSpin]=useState(0)
 return <button className="sm-fire" aria-label={'Longest active streak, '+days+' days. Spin flame'} onClick={()=>setSpin(x=>x+1)}
  onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--turn',((e.clientX-r.left)/r.width-.5)*84+'deg')}}
  onPointerLeave={e=>e.currentTarget.style.setProperty('--turn','0deg')}>
  <span><b key={spin}>{Array.from({length:12},(_,i)=><Flame key={i} size={60} strokeWidth={1.25} style={{transform:'translateZ('+i+'px)'}}/>)}<Flame size={30} fill="#fff4ac" stroke="#ffd56a"/></b></span>
  {days} day{days===1?'':'s'}
 </button>
}
export const Quote=()=> <p className="sm-quote">{quotes[Math.floor(Date.parse(localDay())/86400000)%quotes.length]}</p>
export function XP({value}){
 const [width,move]=useState(0)
 useEffect(()=>{const t=setTimeout(()=>move(value),60);return ()=>clearTimeout(t)},[value])
 return <div className="sm-xp" role="progressbar" aria-label="Progress to next level" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{width:width+'%'}}/></div>
}
function Notes(){
 const [day,date]=useState(localDay),[body,write]=useState(''),[status,set]=useState(''),[busy,wait]=useState(false)
 useEffect(()=>{
  let live=true
  wait(true);write('');set('')
  studio('journal',{day}).then(v=>{if(live)write(v)}).catch(e=>{if(live)set(e.message)}).finally(()=>{if(live)wait(false)})
  return ()=>{live=false}
 },[day])
 async function save(){
  wait(true)
  try{await studio('note',{day,body});set('Saved privately.')}catch(e){set(e.message)}finally{wait(false)}
 }
 return <article className="sm-card"><div className="sm-row"><h3>Private journal</h3>
  <input aria-label="Journal date" type="date" disabled={busy} value={day} onChange={e=>{if(e.target.value&&(status!=='Unsaved changes'||confirm('Discard unsaved changes?')))date(e.target.value)}}/></div>
  <textarea aria-label="Personal notes" maxLength={4000} disabled={busy} value={body} rows={4} placeholder="What worked today? What will you try tomorrow?" onChange={e=>{write(e.target.value);set('Unsaved changes')}}/>
  <div className="sm-row"><span role="status">{status}</span><button className="raised accent" disabled={busy} onClick={save}>Save note</button></div>
 </article>
}
function Report(){
 const [data,set]=useState(null),[error,fail]=useState(''),[added,add]=useState(false),[busy,wait]=useState(false)
 useEffect(()=>{
  Promise.all([0,1].map(offset=>api('analytics',{period:'week',timezone,offset}))).then(set).catch(e=>fail(e.message))
 },[])
 if(!data)return <p>{error||'Loading report…'}</p>
 const [week,last]=data
 const totals=w=>w.days.filter(d=>!d.future).reduce((a,d)=>[a[0]+d.completed,a[1]+d.planned],[0,0])
 const [done,total]=totals(week)
 const weak=week.categories.filter(c=>c.planned>c.completed).sort((a,b)=>a.completed/a.planned-b.completed/b.planned)[0]
 const options=[['Walk for five minutes','Movement'],['Read one page','Reading'],['Write one sentence','Reflection'],['Stretch for two minutes','Flexibility']]
 const suggestion=options.find(([,c])=>!week.categories.some(x=>x.name.toLowerCase()===c.toLowerCase()))
 async function create(){
  wait(true)
  try{await api('habits',{operation:'create',name:suggestion[0],category:suggestion[1],target:1,unit:'time',timezone,weekdays:[1,2,3,4,5,6,7]});add(true)}
  catch(e){fail(e.message)}finally{wait(false)}
 }
 return <article className="sm-card"><div className="sm-row"><h3>Weekly report</h3><Link to="/analytics">See charts</Link></div>
  <p>{week.from} – {week.through}</p><strong>{done} of {total} habits done through today</strong>
  <XP value={total?Math.round(done/total*100):0}/>
  <p>Last week you completed {totals(last).join(' of ')} scheduled habits.</p>
  <h3>Try this next</h3>
  {weak&&<p>{weak.name} has the lowest completion rate this week. Try a two-minute start right after breakfast.</p>}
  {suggestion?<div className="sm-row">{suggestion[0]}<button disabled={busy||added} onClick={create}>{added?'Added ✓':'Add daily habit'}</button></div>:<Link to="/habits">Review your daily goals</Link>}
  {error&&<p role="alert">{error}</p>}
 </article>
}
export function Focus({state}){
 const {timer,change,clock,seconds}=state
 const [full,expand]=useState(false)
 useEffect(()=>{
  const escape=e=>{if(e.key==='Escape')expand(false)}
  const sync=()=>{if(!document.fullscreenElement)expand(false)}
  document.addEventListener('keydown',escape)
  document.addEventListener('fullscreenchange',sync)
  return ()=>{document.removeEventListener('keydown',escape);document.removeEventListener('fullscreenchange',sync)}
 },[])
 function toggle(e){
  if(full){expand(false);if(document.fullscreenElement)document.exitFullscreen()}
  else{expand(true);e.currentTarget.closest('article').requestFullscreen?.().catch(()=>{})}
 }
 const duration=timer?.duration||1500
 return <div className="sm-stack"><h2>Focus</h2>
  <article className={'sm-card sm-focus'+(full?' sky-full':'')}><button onClick={toggle} className="sm-actions">{full?<Minimize size={16}/>:<Maximize size={16}/>}{full?'Exit focus':'Full screen'}</button><Quote/>
   <div className="sm-dial" style={{'--elapsed':100*(1-seconds/duration)+'%'}}><strong>{clock}</strong></div>
   <div className="sm-actions">{[25,5,15].map((m,i)=><button key={m} aria-pressed={duration===m*60} disabled={!!timer?.end}
    onClick={()=>change({duration:m*60,left:m*60})}>{['Focus','Short break','Long break'][i]}</button>)}</div>
   <div className="sm-actions"><button className="raised accent" onClick={()=>change(timer?.end?{duration,left:seconds}:{duration,end:Date.now()+(seconds||duration)*1000})}>
    {timer?.end?<Pause size={16}/>:<Play size={16}/>}{timer?.end?'Pause':seconds===duration?'Start':seconds?'Resume':'Again'}</button>
   <button aria-label="Reset timer" onClick={()=>change({duration,left:duration})}><RotateCcw size={16}/></button></div>
   {!seconds&&<strong role="status">{duration===1500?'Focus complete. Take a break.':'Break complete. Ready to focus?'}</strong>}
  </article>
  <Notes/><Report/>
 </div>
}
export function Rewards({state}){
 const {wallet:w,error,update}=state
 const [board,set]=useState(),[offset,week]=useState(1),[notice,say]=useState('')
 useEffect(()=>{
  let active=true
  set(null);say('')
  api('progress',{operation:'leaderboard',period:'week',offset}).then(v=>{if(active)set(v)}).catch(e=>{if(active)say(e.message)})
  return ()=>{active=false}
 },[offset])
 const winners=board?.rows.filter(r=>r.rank===1&&r.xp>0)
 const styles=(key,items)=><div className="sm-actions">{items.map(([name,price])=>
  <button key={name} className={'sm-choice '+name} aria-pressed={w[key]===name} disabled={w.earned<price} onClick={()=>update('style',{theme:w.theme,frame:w.frame,[key]:name})}>
   <i/>{name}{w.earned<price?' · '+price+' coins':''}</button>)}</div>
 return <div className="sm-stack"><h2>Rewards</h2>{error&&<p role="alert">{error}</p>}
  {w&&<><article className="sm-card"><h3><Coins/> {w.coins} streak coins</h3>
   <p>Daily reward collected · +5 coins today · {w.visits} {w.visits===1?'day':'days'} visited</p>
   <p>Earn 5 coins per day (UTC) and 1 per 10 current XP. Style unlocks use earnings before pet and wheel spending.</p>
   <Link to="/arcade">Mystery box &amp; daily spin ?</Link><Link to="/progress">View achievement badges →</Link></article>
   <article className="sm-card"><h3>Profile frame</h3>{styles('frame',[['plain',0],['gold',5],['aura',25]])}
    <h3>Theme</h3>{styles('theme',[['night',0],['day',0],['ocean',0],['rose',15]])}</article></>}
  <article className="sm-card"><h3><Trophy/> Weekly trophies</h3>
   <p>Top XP among your current friends and you · {board?.from}</p>
   {notice||(!board?'Loading…':winners.length?winners.map(r=><strong key={r.id}>🏆 {r.display_name} · {r.xp} XP</strong>):'No XP earned this week.')}
   <div className="sm-row"><button disabled={offset>=52} onClick={()=>week(offset+1)}>Earlier</button><button disabled={offset===1} onClick={()=>week(offset-1)}>Later</button></div>
  </article>
 </div>
}
