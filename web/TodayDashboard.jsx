import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Bell,Check,Flag,Flame,ListTodo} from 'lucide-react'
import {api} from './api'
import {challenge} from './challenge-service'
import {refreshReminders} from './planner-reminders'
import './today-dashboard.css'
import {SkySettings,useLayoutPrefs} from './SkyWeather'
import {AdventureLinks} from './Adventure'
import {celebrate,Fire,Quote} from './Studio'

const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone

function TodayCard({hidden,label,Icon,link,empty,rows,error,run}){
  if(hidden)return null
  return <div className="today-card">
    <div className="today-heading"><h3><Icon size={19}/>{label}</h3><Link to={link}>Open {label.toLowerCase()}</Link></div>
    {error?<p role="alert">{error}</p>:!rows?<p>Loading…</p>:rows.length===0?<p>{empty}</p>:
      <ul>{rows.map(row=><li key={row.id}>
        <div><strong>{row.title}</strong>{row.detail&&<p>{row.detail}</p>}</div>
        {row.href?<Link className="raised" to={row.href}>View</Link>:
          row.command?<button type="button" className={row.done?'raised today-done':'raised accent'}
            aria-label={(row.done?'Undo ':'Complete ')+row.title} aria-pressed={row.done}
            disabled={row.busy} onClick={()=>run(row.command,row.id,!row.done)}><Check size={16}/>{row.done?'Done':'Tick'}</button>:
            <span className="today-done"><Check size={16}/> Done</span>}
      </li>)}</ul>}
  </div>
}

export default function TodayDashboard({id,name,inbox,version}){
  const [prefs,save]=useLayoutPrefs(id)
  const [state,setState]=useState({})
  const [pending,setPending]=useState({})
  const [notice,setNotice]=useState('')
  const [revision,refresh]=useState(0)
  useEffect(()=>{
    let active=true
    const sources={
      habits:api('habits',{operation:'overview',timezone}),
      planner:api('planner',{operation:'list',scope:'daily',timezone}),
      challenges:challenge('list')
    }
    for(const [key,request] of Object.entries(sources)){
      request.then(value=>{if(active)setState(current=>({...current,[key]:{value}}))})
        .catch(error=>{if(active)setState(current=>({...current,[key]:{error:error.message}}))})
    }
    return ()=>{active=false}
  },[revision,version])
  async function run(command,id,completed){
    setPending(current=>({...current,[id]:true}))
    setNotice('')
    try{
      await command()
      if(completed)celebrate()
      refresh(value=>value+1)
      refreshReminders()
    }catch(error){setNotice(error.message)}
    finally{setPending(current=>({...current,[id]:false}))}
  }

  const habits=state.habits?.value
  const plan=state.planner?.value
  const groups=state.challenges?.value
  const currentDay=plan?.today||habits?.today
  const date=currentDay?new Intl.DateTimeFormat(undefined,{dateStyle:'full',timeZone:'UTC'})
    .format(new Date(currentDay+'T00:00:00Z')):''
  return <div className="today-page">
    <div className="today-hero"><div><h2>Today</h2><p>{name} {date?'· '+date:''}</p><Quote/></div><Fire days={Math.max(0,...(habits?.categories||[]).map(c=>c.current_streak))}/></div>
    {notice&&<p role="alert">{notice}</p>}
    <AdventureLinks page="today"/>
    <SkySettings prefs={prefs} save={save}/>
    <div className="today-grid" style={{gridTemplateColumns:prefs.single?'minmax(0,1fr)':undefined}}>
      <TodayCard hidden={prefs.hidden.includes(0)} label="Habits" Icon={Flame} link="/habits" empty="No habits scheduled today." error={state.habits?.error} run={run}
        rows={habits?.habits.filter(item=>item.scheduled).map(item=>({
          id:item.id,title:item.name,detail:item.amount+' / '+item.target+' '+item.unit,busy:pending[item.id],
          done:item.amount>=item.target,command:item.amount>=item.target?null:()=>api('habits',{
            operation:'checkin',habitId:item.id,day:habits.today,amount:item.target,timezone
          })
        }))}/>
      <TodayCard hidden={prefs.hidden.includes(1)} label="To-do" Icon={ListTodo} link="/planner" empty="No tasks for today yet." error={state.planner?.error} run={run}
        rows={plan?.items.map(item=>({
          id:item.id,title:item.title,busy:pending[item.id],done:item.progress===item.target,
          command:()=>api('planner',{operation:'tick',id:item.id,checked:item.progress<item.target})
        }))}/>
      <TodayCard hidden={prefs.hidden.includes(2)} label="Challenges" Icon={Flag} link="/challenges" empty="No active challenges." error={state.challenges?.error} run={run}
        rows={groups?.challenges.filter(item=>item.state==='joined'&&item.starts_on<=groups.today&&(!item.ends_on||item.ends_on>=groups.today))
          .map(item=>({id:item.id,title:item.title,detail:item.current_streak+' in a row',busy:pending[item.id],
            done:item.ticked_today,command:item.ticked_today?null:()=>challenge('tick',{challengeId:item.id,day:groups.today})
          }))}/>
      <TodayCard hidden={prefs.hidden.includes(3)} label="Reminders" Icon={Bell} link="/alerts" empty="No unread planner reminders." run={run}
        rows={inbox.alerts.filter(item=>!item.seen).map(item=>({id:item.id,title:item.title,
          detail:item.scope==='weekly'?'Weekly target pending':'Task reminder',
          href:'/planner?view='+item.scope+'&offset='+item.period_offset
        }))}/>
    </div>
  </div>
}
