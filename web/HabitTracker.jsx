import React,{useEffect,useState} from 'react'
import {CalendarDays,Check,ChevronLeft,ChevronRight,Flame,ImagePlus,Plus,ShieldCheck} from 'lucide-react'
import {api} from './api'
import {preparePhoto} from './chat-service'
import ShareActivity from './ShareActivity.jsx'
import './habit-tracker.css'

const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone
const habitApi=(operation,payload={})=>api('habits',{operation,timezone,...payload})
const photoPrefix='data:image/webp;base64,'
const categories=['Fitness','Walking and Running','Education and Study','Water Intake','Meditation',
  'Workout and Yoga','Sleep','Nutrition','Coding and Career','Digital Detox','Personal Growth','Finance','Lifestyle']
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const monthFormat=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'})
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'full',timeZone:'UTC'})
const utc=day=>new Date(day+'T00:00:00Z')
const iso=date=>date.toISOString().slice(0,10)

function NewHabit({names,onSaved,onClose}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function save(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const values=Object.fromEntries(form)
    values.weekdays=form.getAll('schedule').map(Number)
    delete values.schedule
    setBusy(true)
    setError('')
    try{await habitApi('create',values);onSaved()}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <form className="habit-card habit-form" onSubmit={save}>
    <h3>New habit</h3>
    <div className="habit-inputs">
      <label>Habit name<input required name="name" maxLength={64} placeholder="Morning walk"/></label>
      <label>Category<input required name="category" maxLength={45} list="habit-categories" placeholder="Choose or type a category"/></label>
      <datalist id="habit-categories">{[...new Set([...names,...categories])].map(name=><option key={name} value={name}/>)}</datalist>
      <label>Daily target<input required type="number" name="target" min="1" max="100000" defaultValue={1}/></label>
      <label>Unit<input required name="unit" maxLength={24} defaultValue="times" placeholder="minutes, glasses, pages…"/></label>
    </div>
    <fieldset><legend>Repeat on</legend><div className="habit-week">
      {weekdays.map((day,index)=><label key={day}>
        <input name="schedule" type="checkbox" value={index+1} defaultChecked/><span>{day}</span>
      </label>)}
    </div></fieldset>
    <label className="habit-reminder">In-app reminder time<input type="time" name="reminder"/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="habit-actions">
      <button type="submit" className="raised accent" disabled={busy}>Create habit</button>
      <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
    </div>
  </form>
}

function Proof({habitId,day}){
  const [photo,setPhoto]=useState('')
  const [error,setError]=useState('')
  async function open(){
    try{
      const proof=await habitApi('proof',{habitId,day})
      if(!proof)throw Error('Photo unavailable.')
      setPhoto(photoPrefix+proof)
    }catch(error){setError(error.message)}
  }
  return <div className="habit-proof">
    <button type="button" onClick={photo?()=>setPhoto(''):open}>{photo?'Hide proof':'View proof'}</button>
    {photo&&<img alt="Habit check-in proof" src={photo}/>}
    {error&&<p role="status">{error}</p>}
  </div>
}

function CheckIn({habit,today,localTime,onChange}){
  const [amount,setAmount]=useState(habit.amount)
  const [photo,setPhoto]=useState('')
  const [removePhoto,setRemovePhoto]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{setAmount(habit.amount)},[habit.amount,today])
  const complete=habit.amount>=habit.target

  async function chooseFile(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    setBusy(true)
    setError('')
    try{setPhoto(await preparePhoto(file));setRemovePhoto(false)}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }

  async function save(event){
    event.preventDefault()
    setBusy(true)
    setError('')
    try{
      await habitApi('checkin',{habitId:habit.id,day:today,amount:Number(amount),
        photo:photo?photo.slice(photoPrefix.length):null,removePhoto})
      setPhoto('')
      setRemovePhoto(false)
      onChange('Check-in saved.')
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }

  async function archive(){
    if(!window.confirm('Archive this habit from tomorrow? Its check-in history will stay in your calendar.'))return
    setBusy(true)
    setError('')
    try{await habitApi('archive',{habitId:habit.id});onChange('Habit archived from tomorrow.')}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }

  return <article className="habit-card">
    <div className="habit-card-heading">
      <div><h3>{habit.name}</h3><p>{habit.category_name} · {habit.weekdays.map(day=>weekdays[day-1]).join(', ')}</p></div>
      {complete&&habit.scheduled&&<span className="habit-complete"><Check size={15}/> Complete</span>}
    </div>
    <p>{habit.scheduled?habit.amount+' / '+habit.target+' '+habit.unit:'Off schedule today'}</p>
    {habit.scheduled&&!complete&&habit.reminder&&<p>
      {localTime>=habit.reminder.slice(0,5)?'Reminder due at ':'Reminder at '}{habit.reminder.slice(0,5)}
    </p>}
    {habit.scheduled&&<form className="habit-checkin" onSubmit={save}>
      <label>Today's progress<input required type="number" min="0" max="100000" value={amount} onChange={event=>setAmount(event.target.value)}/></label>
      <button type="button" disabled={busy} onClick={()=>setAmount(habit.target)}>Use target</button>
      <label className="raised habit-file"><ImagePlus size={16}/>{photo?'Replace photo':'Add photo proof'}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={chooseFile}/>
      </label>
      <button type="submit" className="raised accent" disabled={busy}>Save check-in</button>
      {photo&&<div className="habit-proof habit-full"><img alt="Selected proof" src={photo}/>
        <button type="button" onClick={()=>setPhoto('')} disabled={busy}>Discard photo</button></div>}
      {habit.has_proof&&!photo&&!removePhoto&&<div className="habit-full">
        <Proof key={String(habit.amount)+habit.has_proof} habitId={habit.id} day={today}/>
        <button type="button" disabled={busy} onClick={()=>setRemovePhoto(true)}>Remove saved proof</button>
      </div>}
      {removePhoto&&<p className="habit-full">Proof will be removed when you save. <button type="button" onClick={()=>setRemovePhoto(false)}>Undo</button></p>}
    </form>}
    {complete&&habit.has_proof&&<ShareActivity habitId={habit.id} day={today}/>}
    {error&&<p role="alert">{error}</p>}
    {habit.ends_before?<p>Archived from {dateFormat.format(utc(habit.ends_before))}.</p>:
      <button className="habit-archive" type="button" disabled={busy} onClick={archive}>Archive habit</button>}
  </article>
}

function Calendar({data,category,month,selectMonth,onRestore}){
  const [day,setDay]=useState(null)
  const [details,setDetails]=useState(null)
  const [error,setError]=useState('')
  const [restoring,setRestoring]=useState(false)
  useEffect(()=>{
    if(!day)return
    let active=true
    setDetails(null)
    habitApi('day',{categoryId:category.id,day}).then(result=>{if(active)setDetails(result)})
      .catch(error=>{if(active)setError(error.message)})
    return ()=>{active=false}
  },[day,category])
  const dates=new Map(category.days.map(item=>[item.day,item]))
  const first=utc(month)
  const offset=(first.getUTCDay()+6)%7
  const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()
  const entry=dates.get(day)
  const currentMonth=data.today.slice(0,7)+'-01'
  const canRestore=day&&entry&&day< data.today&&day>=currentMonth&&!entry.restored&&entry.completed<entry.scheduled&&category.restores_left>0
  function turn(delta){
    first.setUTCMonth(first.getUTCMonth()+delta)
    setDay(null)
    setError('')
    selectMonth(iso(first))
  }
  async function restore(){
    if(!window.confirm('Use one '+category.name+' restore for '+dateFormat.format(utc(day))+'?'))return
    setRestoring(true)
    setError('')
    try{await habitApi('restore',{categoryId:category.id,day});onRestore('Streak restored.')}
    catch(error){setError(error.message)}
    finally{setRestoring(false)}
  }
  return <div className="habit-card habit-calendar">
    <div className="habit-card-heading">
      <button type="button" aria-label="Previous month" onClick={()=>turn(-1)}><ChevronLeft size={18}/></button>
      <h3>{monthFormat.format(first)}</h3>
      <button type="button" aria-label="Next month" disabled={month>=currentMonth} onClick={()=>turn(1)}><ChevronRight size={18}/></button>
    </div>
    <div className="habit-days">
      {weekdays.map(name=><span key={name}>{name}</span>)}
      {Array.from({length:offset},(_,index)=><span key={'blank'+index}/>)}
      {Array.from({length:count},(_,index)=>{
        const date=month.slice(0,8)+String(index+1).padStart(2,'0')
        const status=dates.get(date)
        const state=date>data.today?'future':!status?'off':status.restored?'restored':
          status.completed===status.scheduled?'complete':date===data.today?'open':'missed'
        return <button type="button" key={date} className={'habit-date '+state} disabled={date>data.today}
          aria-pressed={day===date} aria-label={date+', '+state} onClick={()=>{setDay(date);setError('')}}>{index+1}</button>
      })}
    </div>
    <div className="habit-legend"><span>● Complete</span><span>● Restored</span><span>● Missed</span><span>● Off day</span></div>
    {day&&<div className="habit-details">
      <h3>{dateFormat.format(utc(day))}</h3>
      {details===null&&!error&&<p>Loading check-ins…</p>}
      {details?.length===0&&<p>No habits scheduled.</p>}
      {details?.map(habit=><div key={habit.id}><strong>{habit.name}</strong><p>{habit.amount} / {habit.target} {habit.unit}</p>
        {habit.has_proof&&<Proof key={day} habitId={habit.id} day={day}/>}
        {habit.has_proof&&habit.amount>=habit.target&&<ShareActivity key={day} habitId={habit.id} day={day}/>}</div>)}
      {entry?.restored&&<p>Protected by a category restore.</p>}
      {canRestore&&<button className="raised accent" onClick={restore} disabled={restoring}><ShieldCheck size={17}/> Use one restore</button>}
    </div>}
    {error&&<p role="alert">{error}</p>}
  </div>
}

export default function HabitTracker(){
  const [data,setData]=useState(null)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [version,refresh]=useState(0)
  const [month,setMonth]=useState(null)
  const [categoryId,setCategoryId]=useState(null)
  const [view,setView]=useState('today')
  const [creating,setCreating]=useState(false)

  useEffect(()=>{
    let current=true
    async function load(){
      try{
        const result=await habitApi('overview',{month})
        if(current){setData(result);setError('')}
      }catch(error){if(current)setError(error.message)}
    }
    load()
    const timer=setInterval(load,60000)
    return ()=>{current=false;clearInterval(timer)}
  },[month,version])

  function updated(message){
    setNotice(message)
    refresh(value=>value+1)
  }

  const category=data?.categories.find(item=>item.id===categoryId)||data?.categories[0]
  return <div className="habit-page">
    <div className="habit-card-heading">
      <div><h2>My habits</h2>{data&&<p>{dateFormat.format(utc(data.today))}</p>}</div>
      {!creating&&<button className="raised accent" onClick={()=>{setCreating(true);setView('today');setNotice('')}}><Plus size={17}/> New habit</button>}
    </div>
    <div className="habit-actions habit-views" aria-label="Habit views">
      <button aria-pressed={view==='today'} className={view==='today'?'raised accent':'raised'} onClick={()=>setView('today')}>Today</button>
      <button aria-pressed={view==='calendar'} className={view==='calendar'?'raised accent':'raised'} onClick={()=>setView('calendar')}><CalendarDays size={16}/> Streaks & calendar</button>
    </div>
    {notice&&<p role="status" className="habit-status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<p>Loading habits…</p>}
    {data&&view==='today'&&<>
      {creating&&<NewHabit names={data.categories.map(item=>item.name)} onClose={()=>setCreating(false)}
        onSaved={()=>{setCreating(false);updated('Habit created.')}}/>}
      {!creating&&data.habits.length===0&&<p className="habit-card">Create a habit and choose the days you want to track it.</p>}
      {data.habits.map(habit=><CheckIn key={habit.id+data.today} habit={habit} today={data.today} localTime={data.localTime} onChange={updated}/>)}
    </>}
    {data&&view==='calendar'&&(category?<>
      <div className="habit-category-picker">
        <label>Category<select value={category.id} onChange={event=>setCategoryId(event.target.value)}>
          {data.categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </div>
      <div className="habit-stats">
        <div><Flame size={19}/><strong>{category.current_streak}</strong><span>Current streak</span></div>
        <div><Flame size={19}/><strong>{category.longest_streak}</strong><span>Longest streak</span></div>
        <div><ShieldCheck size={19}/><strong>{category.restores_left} / 3</strong><span>Restores this month</span></div>
      </div>
      <p className="habit-explainer">Reach every scheduled target to complete a category day. Off days are skipped. Restores cover missed days this month after your first completed day.</p>
      <ShareActivity key={category.id} category={category}/>
      <Calendar key={category.id} data={data} category={category} month={data.month} selectMonth={setMonth} onRestore={updated}/>
    </>:<p className="habit-card">Create a habit to see its category streak and calendar.</p>)}
  </div>
}
