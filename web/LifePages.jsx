import React,{useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Download} from 'lucide-react'
import {api} from './api'
import {preparePhoto} from './chat-service'
import {worldCall,useWorldData} from './Adventure'
import {XP,celebrate} from './Studio'

function Card({data}){
 const ref=useRef()
 useEffect(()=>{
  const c=ref.current.getContext('2d'),g=c.createLinearGradient(0,0,340,1920)
  ;['#19103e','#6a3cc1','#f68c91','#ffcf91'].forEach((color,i)=>g.addColorStop(i/3,color))
  c.fillStyle=g;c.fillRect(0,0,1080,1920)
  for(let i=0;i<100;i++){
   c.fillStyle='#ffffff85';c.beginPath();c.arc(i*937%1080,i*751%1300,1+i%4,0,Math.PI*2);c.fill()
  }
  c.fillStyle='#ffeaba';c.beginPath();c.arc(740,1400,218,0,Math.PI*2);c.fill()
  ;['#9d5198','#452871','#201545'].forEach((col,j)=>{
   c.fillStyle=col;c.beginPath();c.moveTo(0,1920)
   for(let i=0;i<9;i++)c.lineTo(i*135,1420+j*126+115*Math.sin(i*1.4+j*4))
   c.lineTo(1080,1920);c.fill()
  })
  function line(str,y,size,color='#fff'){
   c.font='800 '+size+'px Segoe UI, sans-serif';c.fillStyle=color;c.textAlign='center';c.fillText(str,540,y,940)
  }
  line('STREAKMATE',165,50,'#ffdeaa')
  line(new Date(data.month+'T00:00:00Z').toLocaleString('en',{timeZone:'UTC',month:'long',year:'numeric'}),370,86)
  line(data.checks,755,290,'#ffeda6');line('habits completed',850,62)
  line(data.days+' active days',1060,76);line('One day at a time.',1790,54)
 },[data])
 return <div className="sm-row"><canvas className="sky-recap" ref={ref} width="1080" height="1920" aria-label="Monthly story preview"/>
 <button className="sm-actions" onClick={()=>{
  const a=document.createElement('a')
  a.href=ref.current.toDataURL('image/png');a.download='StreakMate-'+data.month+'.png';a.click()
 }}><Download size={16}/> Download story</button></div>
}
function Photo({photo,pick}){
 const ref=useRef(),[src,set]=useState(''),[error,fail]=useState('')
 useEffect(()=>{
  let live=true
  const observer=new IntersectionObserver(entries=>{
   if(!entries[0].isIntersecting)return
   observer.disconnect()
   api('habits',{operation:'proof',habitId:photo.habitId,day:photo.day}).then(proof=>{
    if(!proof)throw Error('Photo unavailable.')
    if(live)set('data:image/webp;base64,'+proof)
   }).catch(e=>{if(live)fail(e.message)})
  })
  observer.observe(ref.current)
  return ()=>{live=false;observer.disconnect()}
 },[photo])
 return <div ref={ref} className="sky-photo">
  {src?<img src={src} alt={photo.name}/>:<p>{error||'Loading photo…'}</p>}
  <strong>{photo.name}</strong><p>{photo.day}</p>
  <div className="sm-actions">{['Before','After'].map(key=><button key={key} disabled={!src} onClick={()=>pick(key,{...photo,src})}>{key}</button>)}</div>
 </div>
}
export function Memories(){
 const [month,choose]=useState(''),[pair,compare]=useState({})
 const [data,error]=useWorldData('memories',month?{due:month+'-01'}:{})
 const current=data?.month.slice(0,7)
 return <div className="sm-stack"><div className="sm-row"><h2>Memories</h2>
 <input type="month" aria-label="Recap month" value={month||current||''} max={data?.today.slice(0,7)} onChange={e=>choose(e.target.value)}/></div>
 {error&&<p role="alert">{error}</p>}
 {data&&<article className="sm-card"><h3>{data.checks} completions · {data.days} active days</h3>
  <Card data={data}/><p>1080 × 1920 PNG · Only your totals appear on this card.</p></article>}
 <article className="sm-card"><div className="sm-row"><h3>Before & after</h3><button onClick={()=>compare({})}>Clear</button></div>
 <div className="sky-grid">{['Before','After'].map(k=><div key={k}><strong>{k}</strong>
  {pair[k]?<><img src={pair[k].src} alt={pair[k].name}/><p>{pair[k].name} · {pair[k].day}</p></>:<p>Pick from your timeline</p>}</div>)}</div>
 </article>
 <h3>Photo timeline</h3>
 {data&&!data.photos.length&&<Link to="/habits">No photos this month. Add proof to a habit →</Link>}
 <div className="sky-grid">{data?.photos.map(photo=><Photo key={photo.day+photo.habitId} photo={photo} pick={(key,item)=>compare(old=>({...old,[key]:item}))}/>)}</div>
 </div>
}
const labels={challenge:'Transformation',exam:'Exam countdown',fitness:'Fitness log',vision:'Vision board',letter:'Future letter'}
const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000)
export function Goals(){
 const [kind,select]=useState('challenge'),[busy,wait]=useState(false),[notice,say]=useState('')
 const [data,error,set]=useWorldData('goals')
 const items=data?.items.filter(i=>i.kind===kind)||[]
 async function save(operation,payload,form){
  wait(true);say('')
  try{
   if(form&&payload.file?.size)payload.image=await preparePhoto(payload.file)
   delete payload.file
   set(await worldCall(operation,payload))
   form?.reset()
   if(operation==='tick')celebrate()
  }catch(e){say(e.message)}finally{wait(false)}
 }
 function add(e){
  e.preventDefault()
  const f=Object.fromEntries(new FormData(e.currentTarget))
  if(kind==='fitness')f.title=JSON.stringify({kg:f.kg,minutes:f.minutes,activity:f.activity})
  save('add',{kind,...f},e.currentTarget)
 }
 return <div className="sm-stack"><h2>Life goals</h2>
 <div className="sm-actions">{Object.entries(labels).map(([k,name])=><button key={k} disabled={busy} aria-pressed={kind===k} onClick={()=>select(k)}>{name}</button>)}</div>
 {(error||notice)&&<p role="alert">{error||notice}</p>}
 {data&&<><form key={kind} className="sm-card" onSubmit={add}>
  <h3>{labels[kind]}</h3>
  {kind==='fitness'?<>
   <label>Weight (kg)<input name="kg" type="number" required min=".1" max="1000" step=".1"/></label>
   <label>Exercise minutes<input name="minutes" type="number" required min="0" max="1440"/></label>
   <label>Activity<input name="activity" placeholder="Walk, yoga…" maxLength={36}/></label></>:
   kind==='letter'?<textarea required rows={5} name="title" maxLength={2000} aria-label="Letter" placeholder="Dear future me…"/>:
   <input name="title" required maxLength={120} aria-label={labels[kind]} placeholder={kind==='exam'?'Exam name':kind==='vision'?'What are you working toward?':'My daily commitment'}/>}
  {kind==='vision'&&<label>Inspiration photo<input type="file" name="file" accept="image/png,image/jpeg,image/webp"/></label>}
  {kind==='challenge'&&<div className="sm-actions">{[30,60,90].map(n=><label key={n}><input type="radio" name="length" value={n} defaultChecked={n===30}/> {n} days</label>)}</div>}
  {['exam','letter'].includes(kind)&&<label>{kind==='exam'?'Exam day':'Open on'}<input name="due" type="date" required min={new Date(Date.parse(data.today)+86400000).toISOString().slice(0,10)}/></label>}
  <p>Private · {data.today}{kind==='letter'?' · Hidden until the selected date.':''}</p>
  <button className="raised accent" disabled={busy}>{kind==='letter'?'Seal letter':'Save'}</button>
 </form>
 {kind==='fitness'&&items.length>0&&<p>{items.length} logs · {items.reduce((sum,item)=>sum+Number(fitness(item.title).minutes||0),0)} total exercise minutes</p>}
 <div className={kind==='vision'?'sky-grid':'sm-stack'}>
 {items.map(item=>{
  const left=diff(item.due,data.today),length=diff(item.due,item.starts)+1,done=item.ticks.includes(data.today)
  const log=kind==='fitness'?fitness(item.title):null
  return <article className="sm-card" key={item.id}>
   {item.image&&<img src={item.image} alt={item.title}/>}
   <strong style={{whiteSpace:'pre-wrap'}}>{log?log.kg+' kg · '+log.minutes+' min · '+log.activity:item.title||'Sealed until '+item.due}</strong>
   {kind==='challenge'?<>
    <XP value={item.ticks.length*100/length}/><p>{item.ticks.length} / {length} days complete · Ends {item.due}</p>
    <button disabled={busy||done||left<0} onClick={()=>save('tick',{id:item.id})}>{left<0?'Ended':done?'Done today ✓':'Tick today'}</button>
   </>:kind==='exam'?<p>{item.due} · {left>0?left+' days left':left===0?'Today':'Passed'}</p>:<small>{item.starts}</small>}
   <button disabled={busy} onClick={()=>{if(confirm('Remove this entry permanently?'))save('remove',{id:item.id})}}>Remove</button>
  </article>
 })}
 </div></>}
 </div>
}
function fitness(text){
 try{return JSON.parse(text)||{}}catch{return {}}
}
