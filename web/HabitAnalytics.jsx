import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {BarChart3,CalendarDays,Check,ChevronLeft,ChevronRight,Flame,ShieldCheck} from 'lucide-react'
import {api} from './api'
import './habit-analytics.css'

const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone
const toDate=day=>new Date(day+'T00:00:00Z')
const fullDate=new Intl.DateTimeFormat(undefined,{dateStyle:'long',timeZone:'UTC'})
const shortDate=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
const rangeDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'})
const weekday=new Intl.DateTimeFormat(undefined,{weekday:'short',timeZone:'UTC'})
const number=new Intl.NumberFormat()
const percent=(completed,planned)=>planned?Math.round(completed*100/planned):null
const rate=(completed,planned)=>planned?percent(completed,planned)+'%':'—'
const plural=(count,word)=>word+(count===1?'':'s')
const dateRange=(start,end)=>start===end?rangeDate.format(toDate(start)):rangeDate.formatRange(toDate(start),toDate(end))

function useAnalytics(period,offset,category){
  const [response,setResponse]=useState(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [retry,setRetry]=useState(0)

  useEffect(()=>{
    let current=true
    let request=0
    async function load(){
      const version=++request
      try{
        const data=await api('analytics',{period,offset,category,timezone})
        if(current&&version===request){setResponse(data);setError('');setLoading(false)}
      }catch(error){
        if(current&&version===request){setResponse(null);setError(error.message);setLoading(false)}
      }
    }
    setLoading(true)
    setError('')
    load()
    const timer=setInterval(load,60000)
    window.addEventListener('focus',load)
    return ()=>{
      current=false
      clearInterval(timer)
      window.removeEventListener('focus',load)
    }
  },[period,offset,category,retry])

  return {data:response,error,loading,reload:()=>setRetry(value=>value+1)}
}

function dayText(day){
  if(day.future)return 'Upcoming'
  if(!day.planned)return 'Off day'
  return day.completed+' of '+day.planned+' targets'+(day.restored?', '+day.restored+' restored '+plural(day.restored,'category day'):'')
}

function ProgressChart({days,period,today}){
  const [selected,setSelected]=useState('')
  const current=days.find(day=>day.day===selected)||[...days].reverse().find(day=>!day.future&&day.planned)
    ||days.find(day=>day.day===today)||days.at(-1)
  return <section className="analytics-card analytics-chart" aria-labelledby="daily-chart-title">
    <div className="analytics-heading">
      <div><h3 id="daily-chart-title">Daily completion</h3><p>Percent of scheduled habit targets reached each day.</p></div>
      <BarChart3 size={22} aria-hidden="true"/>
    </div>
    <div className="analytics-plot">
      <div className="analytics-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
      <div className={'analytics-chart-scroll '+(period==='month'?'monthly':'')}>
        <div className="analytics-columns" style={{'--day-count':days.length}}>
          {days.map(day=>{
            const parsed=toDate(day.day)
            const description=fullDate.format(parsed)+': '+dayText(day)
            return <button type="button" key={day.day} className={'analytics-column'+(day.future?' future':'')+(!day.planned?' off':'')}
              aria-label={description} aria-pressed={current?.day===day.day} onClick={()=>setSelected(day.day)}>
              <span className="analytics-track" aria-hidden="true">
                <span className={'analytics-bar'+(day.planned?' scheduled':'')} style={{'--rate':(percent(day.completed,day.planned)||0)+'%'}}/>
                {day.restored>0&&<span className="analytics-restore-dot"/>}
              </span>
              <span className="analytics-day-label">{period==='week'?weekday.format(parsed):parsed.getUTCDate()}</span>
            </button>
          })}
        </div>
      </div>
    </div>
    <div className="analytics-key">
      <span><i/>Targets reached</span><span><i/>Restored category day</span><span><i/>Off day or upcoming</span>
    </div>
    {current&&<div className="analytics-day-detail" role="status">
      <strong>{fullDate.format(toDate(current.day))}</strong>
      <span>{dayText(current)}{current.planned?' · '+rate(current.completed,current.planned):''}</span>
    </div>}
  </section>
}

function CategoryStats({categories,selected,selectCategory}){
  return <section className="analytics-card" aria-labelledby="category-stats-title">
    <div className="analytics-heading">
      <div><h3 id="category-stats-title">Category stats</h3><p>Target completion for this period. Streak records are all-time.</p></div>
      <Check size={21} aria-hidden="true"/>
    </div>
    {!categories.length?<p>Create a habit to see category stats.</p>:<div className="analytics-categories">
      {categories.map(category=><article className={'analytics-category'+(selected===category.id?' selected':'')} key={category.id}>
        <div className="analytics-heading">
          <h4>{category.name}</h4>
          <button type="button" aria-pressed={selected===category.id} onClick={()=>selectCategory(selected===category.id?'':category.id)}>
            {selected===category.id?'Clear filter':'View category'}
          </button>
        </div>
        <div className="analytics-category-rate">
          <span>{number.format(category.completed)} / {number.format(category.planned)} targets</span>
          <strong>{rate(category.completed,category.planned)}</strong>
        </div>
        {category.planned>0&&<progress value={category.completed} max={category.planned} aria-label={category.name+' completion'}/>}
        <div className="analytics-category-meta">
          <span><Flame size={15}/> Current {category.current_streak}d · Best {category.longest_streak}d</span>
          {category.restored>0&&<span><ShieldCheck size={15}/> {category.restored} restored</span>}
        </div>
      </article>)}
    </div>}
  </section>
}

function StreakHistory({runs,category}){
  return <section className="analytics-card" aria-labelledby="streak-history-title">
    <div className="analytics-heading">
      <div><h3 id="streak-history-title">Streak history</h3>
        <p>{category?category.name+' runs':'Category runs'} in this period. Off days are skipped, and restores protect a run.</p></div>
      <Flame size={22} aria-hidden="true"/>
    </div>
    {runs.length===0?<p>No completed streak days in this period.</p>:<ol className="analytics-runs">
      {runs.map(run=><li key={run.id+run.started}>
        <div className="analytics-run-icon"><Flame size={18} fill="#ffaf63" aria-hidden="true"/></div>
        <div>
          <strong>{run.name}</strong>
          <p>{dateRange(run.started,run.ended)}{run.restored_days>0?' · '+run.restored_days+' restored':''}</p>
        </div>
        <div className="analytics-run-length"><strong>{run.length} {plural(run.length,'day')}</strong>
          <p>{run.active?'Current streak':'Ended'}</p></div>
      </li>)}
    </ol>}
  </section>
}

export default function HabitAnalytics(){
  const [period,setPeriod]=useState('week')
  const [offset,setOffset]=useState(0)
  const [category,setCategory]=useState('')
  const {data,error,loading,reload}=useAnalytics(period,offset,category)
  const shown=loading?null:data
  const selectedCategory=data?.categories.find(item=>item.id===category)
  const totals=shown?.days.reduce((acc,day)=>({
    completed:acc.completed+day.completed,planned:acc.planned+day.planned,
    active:acc.active+Number(day.completed>0),restored:acc.restored+day.restored
  }),{completed:0,planned:0,active:0,restored:0})

  return <div className="analytics-page">
    <div className="analytics-heading">
      <div><h2>Habit analytics</h2><p>See how often you reach your targets and how your streaks change over time.</p></div>
      <Link className="raised" to="/habits"><CalendarDays size={17}/> My habits</Link>
    </div>
    <div className="analytics-controls">
      <div className="analytics-buttons" aria-label="Analytics period">
        {[['week','Weekly'],['month','Monthly']].map(([value,label])=><button type="button" key={value}
          className={period===value?'raised accent':'raised'} aria-pressed={period===value}
          onClick={()=>{setPeriod(value);setOffset(0)}}>{label}</button>)}
      </div>
      <label>Category<select value={category} onChange={event=>setCategory(event.target.value)}>
        <option value="">All categories</option>
        {data?.categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </div>
    <div className="analytics-period">
      <button type="button" aria-label="Previous analytics period" onClick={()=>setOffset(value=>value+1)} disabled={loading||offset>=1200}><ChevronLeft size={18}/></button>
      <p>{shown?dateRange(shown.from,shown.through):loading?'Loading period…':'Period unavailable'}</p>
      <button type="button" aria-label="Next analytics period" onClick={()=>setOffset(value=>value-1)} disabled={loading||offset===0}><ChevronRight size={18}/></button>
    </div>
    {error&&<div className="analytics-card"><p role="alert">{error}</p><button type="button" onClick={reload}>Try again</button></div>}
    {shown&&<>
      <div className="analytics-metrics">
        <div><Check size={19}/><strong>{number.format(totals.completed)} / {number.format(totals.planned)}</strong><span>Targets reached</span></div>
        <div><BarChart3 size={19}/><strong>{rate(totals.completed,totals.planned)}</strong><span>Completion rate</span></div>
        <div><CalendarDays size={19}/><strong>{totals.active}</strong><span>Days with a habit done</span></div>
        <div><ShieldCheck size={19}/><strong>{totals.restored}</strong><span>Restored category days</span></div>
      </div>
      <ProgressChart key={shown.from+'/'+period+'/'+category} days={shown.days} period={period} today={shown.today}/>
      <CategoryStats categories={shown.categories} selected={category} selectCategory={setCategory}/>
      <StreakHistory runs={shown.runs} category={selectedCategory}/>
      <p className="analytics-note">Future days are excluded from completion rates. Restores protect streaks and are counted separately from targets reached.</p>
    </>}
  </div>
}
