import React,{useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Flame,Send,Users} from 'lucide-react'
import {api} from './api'

const call=(operation,fields)=>api('studio',{operation,...fields})
const time=value=>new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
function usePoll(operation,room,interval){
 const [data,set]=useState(null),[error,fail]=useState('')
 const serial=useRef(0)
 async function load(){
  const id=++serial.current
  try{
   const result=await call(operation,{room})
   if(id===serial.current){set(result);fail('')}
  }catch(e){if(id===serial.current){set(null);fail(e.message)}}
 }
 useEffect(()=>{
  load()
  const timer=setInterval(()=>{if(!document.hidden)load()},interval)
  window.addEventListener('focus',load)
  return ()=>{serial.current++;clearInterval(timer);window.removeEventListener('focus',load)}
 },[room])
 return [data,error,load]
}
function Thread({room,id,close}){
 const [lines,error,refresh]=usePoll('lines',room.id,3000)
 const [body,type]=useState(''),[busy,wait]=useState(false),[notice,say]=useState('')
 const list=useRef()
 useEffect(()=>{
  const el=list.current
  if(el)el.scrollTop=el.scrollHeight
 },[lines?.at(-1)?.id])
 async function send(e){
  e.preventDefault()
  wait(true);say('')
  try{await call('post',{room:room.id,body});type('');await refresh()}catch(e){say(e.message)}finally{wait(false)}
 }
 return <article className="sm-card">
  <div className="sm-row"><h3>{room.title} · {room.size}</h3><button onClick={close}>Back</button></div>
  <div className="sm-lines" role="log" ref={list}>{lines?.map(l=><div key={l.id} className={l.owner===id?'mine':''}>
   <small>{l.display_name} · {time(l.created)}</small><div>{l.body}</div></div>)}
   {lines?.length===0&&<p>Start the conversation.</p>}</div>
  <form className="sm-row" onSubmit={send}><input placeholder="Message group" aria-label="Message group" required maxLength={1000} value={body} onChange={e=>type(e.target.value)}/>
  <button aria-label="Send message" className="raised accent" disabled={!body.trim()||busy||!lines}><Send size={17}/></button></form>
  {(error||notice)&&<p role="alert">{error||notice}</p>}
 </article>
}

export default function Circle({id,state}){
 const [data,error,refresh]=usePoll('circle',undefined,15000)
 const [notice,say]=useState(''),[busy,wait]=useState(false)
 const [room,open]=useState(''),[story,write]=useState('')
 const {wallet,update}=state
 async function act(op,fields,success){
  wait(true);say('')
  try{
   const result=await call(op,fields)
   await refresh()
   success?.(result)
  }catch(e){say(e.message)}finally{wait(false)}
 }
 const friends=data?.friends.filter(p=>p.id!==id)||[]
 const current=data?.rooms.find(r=>r.id===room)
 return <div className="sm-stack"><div className="sm-row"><h2>Circle</h2><Link to="/explore">Find friends</Link></div>
  {(error||notice||state.error)&&<p role="status">{error||notice||state.error}</p>}
  {wallet&&<label><input type="checkbox" checked={wallet.visible} onChange={e=>update('presence',{visible:e.target.checked})}/> Show friends my online status and last seen</label>}
  {data&&<>
   <article className="sm-card"><h3><Flame/> Friend streaks</h3>
    <p>Consecutive check-in days across all habits, through today or yesterday (UTC). A nudge sends a chat reminder once a day.</p>
    {[...data.friends].sort((a,b)=>b.streak-a.streak).map(p=><div className="sm-row sm-person" key={p.id}>
     <span className="friend-avatar" data-ring={p.frame}>{p.display_name[0].toUpperCase()}</span>
     <div><Link to={p.id===id?'/profile':'/member/'+p.id}>{p.id===id?'You':p.display_name}</Link>
     <p>{p.streak} days {p.seen&&(Date.now()-Date.parse(p.seen)<90000?'· Online':'· Last seen '+time(p.seen))}</p></div>
     {p.id!==id&&<button disabled={busy||p.nudged} onClick={()=>act('nudge',{peer:p.id},()=>say('Reminder sent in Messages.'))}>{p.nudged?'Sent ✓':'Nudge'}</button>}
    </div>)}
   </article>
   <article className="sm-card"><h3>24-hour stories</h3><p>Share a short progress update with friends.</p>
    <form className="sm-row" onSubmit={e=>{e.preventDefault();act('story',{body:story},()=>write(''))}}>
     <input placeholder="Today I…" aria-label="Progress update" maxLength={240} value={story} onChange={e=>write(e.target.value)}/>
     <button className="raised accent" disabled={busy||!story.trim()}>Share</button>
    </form>
    {data.stories.filter(s=>Date.parse(s.created)+86400000>Date.now()).map(s=><div key={s.id} className="sm-story">
     <div className="sm-row"><strong>{data.friends.find(p=>p.id===s.owner)?.display_name}</strong>
     <small>Until {time(Date.parse(s.created)+86400000)}</small>
     {s.owner===id&&<button disabled={busy} onClick={()=>act('remove_story',{id:s.id})}>Remove</button>}</div>{s.body}
    </div>)}
   </article>
   {current?.active?<Thread key={room} room={current} id={id} close={()=>open('')}/>:
   <article className="sm-card"><h3><Users/> Group chat</h3>
    {data.rooms.map(r=><div key={r.id} className="sm-row">
     <button disabled={!r.active} onClick={()=>open(r.id)}>{r.title} · {r.active?r.size+' members':'Paused'}</button>
     <small>{r.latest&&time(r.latest)}</small>
     <button disabled={busy} onClick={()=>{if(confirm('Leave this group?'))act('leave',{room:r.id})}}>Leave</button>
    </div>)}
    <p>Choose 2–11 friends who are also friends with each other. The chat pauses if a friendship ends.</p>
    <form className="sm-stack" onSubmit={e=>{
     e.preventDefault()
     const f=new FormData(e.currentTarget)
     act('room',{members:f.getAll('member'),body:f.get('title')},open)
    }}>
     <input name="title" aria-label="Group name" placeholder="Group name" maxLength={48} required/>
     {friends.map(p=><label key={p.id}><input type="checkbox" name="member" value={p.id}/> {p.display_name} · @{p.username}</label>)}
     <button className="raised accent" disabled={busy||friends.length<2}>Create group</button>
    </form>
   </article>}
  </>}
 </div>
}
