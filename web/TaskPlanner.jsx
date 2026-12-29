import {celebrate} from './Studio'
import React,{useEffect,useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {Bell,CalendarDays,Check,ChevronLeft,ChevronRight,ListTodo,Minus,Pencil,Plus,Target,Trash2} from 'lucide-react'
import {api} from './api'
import {refreshReminders,reminders} from './planner-reminders'
import './task-planner.css'

const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone
const formatter=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'})
const longDate=new Intl.DateTimeFormat(undefined,{dateStyle:'full',timeZone:'UTC'})
const asDate=value=>new Date(value+'T00:00:00Z')
const planner=(operation,payload)=>api('planner',{operation,timezone,...payload})
const timeFormat=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit',timeZone:'UTC'})
const displayTime=value=>timeFormat.format(new Date('2000-01-01T'+value.slice(0,5)+':00Z'))
const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']

function WeeklyReminderSettings(){
  const [saved,setSaved]=useState(null)
  const [day,setDay]=useState('7')
  const [time,setTime]=useState('18:00')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    reminders('settings').then(result=>{
      if(active){setSaved(result);setDay(String(result.weekly_day));setTime(result.weekly_time.slice(0,5))}
    }).catch(error=>{if(active)setNotice(error.message)})
    return ()=>{active=false}
  },[])
  async function save(event){
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try{
      setSaved(await reminders('save_settings',{weeklyDay:Number(day),weeklyTime:time}))
      setNotice('Weekly reminder saved.')
      refreshReminders()
    }catch(error){setNotice(error.message)}
    finally{setBusy(false)}
  }
  return <div>
    {saved&&<>
      <p>Pending weekly targets are due {weekdays[saved.weekly_day-1]} at {displayTime(saved.weekly_time)} ({saved.timezone}).</p>
      <form className="planner-add" onSubmit={save}>
        <label>Reminder day<select value={day} onChange={event=>setDay(event.target.value)}>
          {weekdays.map((label,index)=><option key={label} value={index+1}>{label}</option>)}
        </select></label>
        <label className="planner-reminder-input">Weekly reminder time<input type="time" required value={time} onChange={event=>setTime(event.target.value)}/></label>
        <button className="raised accent" disabled={busy}>Save reminder</button>
      </form>
    </>}
    {notice&&<p role="status">{notice}</p>}
  </div>
}

function PlannerItem({item,onChange}){
  const [editing,setEditing]=useState(false)
  const [title,setTitle]=useState(item.title)
  const [reminderTime,setReminderTime]=useState(item.reminder_time?.slice(0,5)||'')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const completed=item.progress===item.target
  const counter=item.scope==='weekly'&&item.target>1

  async function save(operation,details={}){
    setBusy(true)
    setError('')
    try{
      const updated=await planner(operation,{id:item.id,...details})
      if(!completed&&updated&&updated.progress===updated.target&&['tick','step'].includes(operation))celebrate()
      onChange(operation==='delete'?null:updated,item.id)
      if(operation==='edit')setEditing(false)
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }

  function remove(){
    if(window.confirm('Delete “'+item.title+'”?'))save('delete')
  }

  return <li className={'planner-item'+(completed?' completed':'')}>
    <div className="planner-item-line">
      <button type="button" role="checkbox" className="planner-check" aria-checked={completed}
        aria-label={item.title} disabled={busy} onClick={()=>save('tick',{checked:!completed})}>
        <Check size={20} aria-hidden="true"/>
      </button>
      <div className="planner-item-name"><strong>{item.title}</strong>
        {item.scope==='weekly'&&<span>{item.progress} / {item.target}</span>}
        {item.reminder_time&&<span className="planner-reminder-chip"><Bell size={13}/> {displayTime(item.reminder_time)}</span>}
      </div>
      <div className="planner-item-actions">
        <button type="button" aria-label={'Edit '+item.title} disabled={busy}
          onClick={()=>{setTitle(item.title);setReminderTime(item.reminder_time?.slice(0,5)||'');setEditing(!editing)}}><Pencil size={16}/></button>
        <button type="button" aria-label={'Delete '+item.title} disabled={busy} onClick={remove}><Trash2 size={16}/></button>
      </div>
    </div>
    {counter&&<div className="planner-count">
      <progress aria-label={'Progress for '+item.title} max={item.target} value={item.progress}/>
      <button type="button" aria-label={'Decrease '+item.title} disabled={busy||item.progress===0} onClick={()=>save('step',{delta:-1})}><Minus size={16}/></button>
      <button type="button" aria-label={'Increase '+item.title} disabled={busy||completed} onClick={()=>save('step',{delta:1})}><Plus size={16}/></button>
    </div>}
    {editing&&<form className="planner-edit" onSubmit={event=>{
      event.preventDefault()
      if(title.trim())save('edit',{title,reminderTime})
    }}>
      <input aria-label="Edit task name" value={title} autoFocus maxLength={100} onChange={event=>setTitle(event.target.value)} required/>
      {item.scope==='daily'&&<label>Reminder time
        <input type="time" value={reminderTime} onChange={event=>setReminderTime(event.target.value)}/>
      </label>}
      {item.scope==='daily'&&reminderTime&&<button type="button" disabled={busy} onClick={()=>setReminderTime('')}>Clear reminder</button>}
      <button type="submit" className="raised accent" disabled={busy||!title.trim()}>Save</button>
      <button type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </li>
}

function AddItem({scope,offset,from,onAdd}){
  const [title,setTitle]=useState('')
  const [target,setTarget]=useState('1')
  const [reminderTime,setReminderTime]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const weekly=scope==='weekly'
  async function submit(event){
    event.preventDefault()
    if(!title.trim()||busy)return
    setBusy(true)
    setError('')
    try{
      const item=await planner('create',{scope,offset,startsOn:from,title,target:Number(target),reminderTime})
      onAdd(item)
      setTitle('')
      setTarget('1')
      setReminderTime('')
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <form className="planner-add" onSubmit={submit}>
    <label>{weekly?'Weekly target':'Task'}
      <input value={title} onChange={event=>setTitle(event.target.value)}
        maxLength={100} required placeholder={weekly?'Read three chapters':'Send the project update'}/>
    </label>
    {weekly&&<label className="planner-target-amount">Target count
      <input type="number" min={1} max={100} required value={target} onChange={event=>setTarget(event.target.value)}/>
    </label>}
    {!weekly&&<label className="planner-reminder-input">Reminder time <span>(optional)</span>
      <input type="time" value={reminderTime} onChange={event=>setReminderTime(event.target.value)}/>
    </label>}
    <button className="raised accent" type="submit" disabled={busy||!title.trim()}>
      <Plus size={17}/> {weekly?'Add target':'Add task'}
    </button>
    {error&&<p role="alert">{error}</p>}
  </form>
}

export default function TaskPlanner({notifications}){
  const [search]=useSearchParams()
  const initialScope=search.get('view')==='weekly'?'weekly':'daily'
  const requestedOffset=Number(search.get('offset'))
  const [scope,setScope]=useState(initialScope)
  const [offsets,setOffsets]=useState({daily:0,weekly:0,[initialScope]:
    Number.isInteger(requestedOffset)?Math.max(-520,Math.min(520,requestedOffset)):0})
  const [result,setResult]=useState(null)
  const [revision,refresh]=useState(0)
  const offset=offsets[scope]
  const key=scope+'/'+offset
  const current=result?.key===key?result:null
  const data=current?.data
  const weekly=scope==='weekly'

  useEffect(()=>{
    let active=true
    let request=0
    async function load(){
      const token=++request
      try{
        const data=await planner('list',{scope,offset})
        if(active&&token===request)setResult({key,data})
      }catch(error){
        if(active&&token===request)setResult({key,error:error.message})
      }
    }
    load()
    window.addEventListener('focus',load)
    return ()=>{active=false;window.removeEventListener('focus',load)}
  },[scope,offset,key,revision])

  function update(item,id=item?.id){
    setResult(previous=>{
      if(previous?.key!==key||!previous.data)return previous
      const items=previous.data.items
      return {...previous,data:{...previous.data,items:item
        ?items.some(entry=>entry.id===id)?items.map(entry=>entry.id===id?item:entry):[...items,item]
        :items.filter(entry=>entry.id!==id)}}
    })
    refresh(value=>value+1)
    refreshReminders()
  }

  const complete=data?.items.filter(item=>item.progress===item.target).length??0
  const periodLabel=data&&(weekly?formatter.formatRange(asDate(data.from),asDate(data.through)):longDate.format(asDate(data.from)))
  const changeDate=delta=>setOffsets(previous=>({...previous,[scope]:previous[scope]+delta}))

  return <div className="planner-page">
    <div className="planner-heading">
      <div><h2>Planner</h2><p>Tick off daily work and track your weekly targets.</p></div>
      <div className="planner-emblem" aria-hidden="true"><ListTodo size={27}/></div>
    </div>
    <div className="planner-tabs" aria-label="Planner views">
      <button className={weekly?'raised':'raised accent'} aria-pressed={!weekly} onClick={()=>setScope('daily')}><CalendarDays size={17}/> Daily To-Do</button>
      <button className={weekly?'raised accent':'raised'} aria-pressed={weekly} onClick={()=>setScope('weekly')}><Target size={17}/> Weekly Targets</button>
    </div>
    <div className="planner-card planner-notification-settings">
      <div>
        <h3><Bell size={17}/> Planner reminders</h3>
        {weekly?<WeeklyReminderSettings/>:
          <p>Choose a time to get an alert if a daily task is still open.{data?' Time zone: '+data.timezone+'.':''}</p>}
      </div>
      {notifications.supported&&<button type="button" onClick={notifications.toggleBrowser}>
        {notifications.browserEnabled?'Turn off browser reminders':notifications.background?'Enable push reminders':'Enable browser reminders'}
      </button>}
      {notifications.permissionNote&&<p role="status">{notifications.permissionNote}</p>}
    </div>
    <div className="planner-card">
      <div className="planner-period">
        <button type="button" aria-label={weekly?'Previous week':'Previous day'} disabled={offset<=-520} onClick={()=>changeDate(-1)}><ChevronLeft size={18}/></button>
        <div><h3>{periodLabel|| (current?.error?'Period unavailable':'Loading…')}</h3>
          {data&&<p role="status">{complete} of {data.items.length} {weekly?'targets':'tasks'} done</p>}
        </div>
        <button type="button" aria-label={weekly?'Next week':'Next day'} disabled={offset>=520} onClick={()=>changeDate(1)}><ChevronRight size={18}/></button>
      </div>
      {offset!==0&&<button className="planner-reset" onClick={()=>setOffsets(previous=>({...previous,[scope]:0}))}>{weekly?'This week':'Today'}</button>}
      {data&&<AddItem key={key+'/'+data.from} scope={scope} offset={offset} from={data.from} onAdd={update}/>}
      {current?.error&&<div className="planner-error"><p role="alert">{current.error}</p><button onClick={()=>refresh(value=>value+1)}>Try again</button></div>}
    </div>
    {data?.items.length===0&&<p className="planner-empty">{weekly?'No targets for this week yet.':'No tasks for this day yet.'}</p>}
    {data?.items.length>0&&<ul className="planner-list" aria-label={weekly?'Weekly targets':'Daily tasks'}>
      {data.items.map(item=><PlannerItem key={item.id} item={item} onChange={update}/>)}
    </ul>}
  </div>
}
