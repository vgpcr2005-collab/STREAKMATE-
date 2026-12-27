import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Award,CalendarCheck,Check,ChevronLeft,ChevronRight,Compass,Flame,LockKeyhole,Sparkles,Target,Trophy,Zap} from 'lucide-react'
import {api} from './api'
import './progress-center.css'

const progressApi=(operation,payload={})=>api('progress',{operation,...payload})
const badges=[
  ['first_checkin','First Check-In','Complete your first daily habit.',Target],
  ['ten_checkins','Ten Check-Ins','Complete 10 daily habits.',Check],
  ['three_categories','Well Rounded','Check in successfully across 3 categories.',Compass],
  ['three_day_streak','Getting Consistent','Reach a 3-day category streak.',Flame],
  ['seven_day_streak','Streak Keeper','Reach a 7-day category streak.',Flame],
  ['thirty_day_streak','Month of Momentum','Reach a 30-day category streak.',Flame],
  ['weekly_goal','Weekly Goal','Complete a habit on 5 days in one week.',CalendarCheck],
  ['monthly_goal','Monthly Goal','Complete a habit on 15 days in one month.',CalendarCheck],
  ['level_five','Level Five','Reach level 5.',Trophy]
]
const dates=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'})
const number=new Intl.NumberFormat()
const periods=[['week','Weekly'],['month','Monthly'],['all','All time']]

function levelTitle(level){
  if(level<=5)return 'Beginner'
  if(level<=10)return 'Habit Builder'
  if(level<=20)return 'Consistency Master'
  if(level<=35)return 'Discipline Pro'
  if(level<=50)return 'Legend'
  return 'Elite'
}

function periodLabel(data){
  if(!data?.from)return 'All recorded check-ins'
  const start=new Date(data.from+'T00:00:00Z')
  const end=new Date(new Date(data.until+'T00:00:00Z').getTime()-86400000)
  return dates.formatRange(start,end)
}

function useProgress(operation,period,offset,category){
  const [state,setState]=useState({data:null,error:'',loading:true})
  useEffect(()=>{
    let active=true
    let sequence=0
    const load=async(showLoading=false)=>{
      const request=++sequence
      if(showLoading)setState(previous=>({...previous,loading:true,error:''}))
      try{
        const data=await progressApi(operation,{period,offset,category})
        if(active&&request===sequence)setState({data,error:'',loading:false})
      }catch(error){
        if(active&&request===sequence)setState({data:null,error:error.message,loading:false})
      }
    }
    const focus=()=>load()
    load(true)
    const timer=setInterval(focus,15000)
    window.addEventListener('focus',focus)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus)}
  },[operation,period,offset,category])
  return state
}

export function ProfileProgress(){
  const {data}=useProgress('summary')
  if(!data)return null
  return <Link to="/progress" className="profile-progress">
    <Zap size={18} fill="currentColor"/>
    <span>Level {data.level} · {levelTitle(data.level)}</span>
    <strong>{number.format(data.xp)} XP</strong>
  </Link>
}

export function ProgressCenter(){
  const {data,error,loading}=useProgress('summary')
  const earned=data?badges.filter(([key])=>data.badges[key]).length:0
  return <div className="progress-page">
    <div className="progress-heading">
      <div><h2>Your progress</h2><p>Earn XP through habit check-ins, streaks, and consistency goals.</p></div>
      <Link to="/leaderboard" className="raised accent"><Trophy size={17}/> Leaderboard</Link>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!data&&loading&&<p role="status">Loading progress…</p>}
    {data&&<>
      <div className="level-card">
        <div className="level-orb" aria-hidden="true"><Zap size={32} fill="#ffd596"/></div>
        <div className="level-info">
          <span className="level-title">Level {data.level} · {levelTitle(data.level)}</span>
          <strong>{number.format(data.xp)} XP</strong>
          <progress value={data.progress} max={100} aria-label="Progress to next level"/>
          <span>{100-data.progress} XP to level {data.level+1}</span>
        </div>
      </div>
      <div className="progress-section-heading"><h3>Achievement badges</h3><span>{earned} of {badges.length} earned</span></div>
      <div className="badge-grid">
        {badges.map(([key,label,description,Icon])=>{
          const unlocked=data.badges[key]
          return <article key={key} className={'badge-card'+(unlocked?' earned':'')}>
            <div className="badge-emblem"><Icon size={24}/></div>
            <div><h4>{label}</h4><p>{description}</p></div>
            <span className="badge-state">{unlocked?<Award size={15}/>:<LockKeyhole size={15}/>}
              {unlocked?'Earned':'Locked'}</span>
          </article>
        })}
      </div>
      <details className="progress-rules"><summary>How XP works</summary>
        <ul>
          <li>Each completed daily habit earns 10 XP, up to 50 check-in XP per day.</li>
          <li>Category streaks award one-time bonuses at 3, 7, 14, 30, 60 and 100 days. If several milestones fall on the same date, the highest bonus applies.</li>
          <li>Complete a habit on 5 days in a week for 25 XP, or on 15 days in a month for 60 XP.</li>
          <li>Each 100 XP adds one level. If you edit a completion below its target, XP and badges are recalculated.</li>
        </ul>
      </details>
    </>}
  </div>
}

export function Leaderboard({userId}){
  const [period,setPeriod]=useState('week')
  const [offset,setOffset]=useState(0)
  const [category,setCategory]=useState('')
  const {data,error,loading}=useProgress('leaderboard',period,offset,category)
  const board=loading?null:data
  return <div className="progress-page">
    <div className="progress-heading">
      <div><h2>Friends leaderboard</h2><p>Rankings include you and your accepted friends.</p></div>
      <Link to="/progress" className="raised"><Award size={17}/> Your progress</Link>
    </div>
    <div className="board-controls">
      <div className="board-tabs" aria-label="Ranking period">
        {periods.map(([value,label])=><button key={value} className={period===value?'raised accent':'raised'}
          aria-pressed={period===value} onClick={()=>{setPeriod(value);setOffset(0)}}>{label}</button>)}
      </div>
      <label>Category
        <select value={category} onChange={event=>setCategory(event.target.value)}>
          <option value="">All categories</option>
          {category&&!data?.categories.some(item=>item.key===category)&&<option value={category}>{category}</option>}
          {data?.categories.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
    </div>
    <div className="board-range">
      {period!=='all'&&<button aria-label="Previous period" disabled={loading||offset>=1200} onClick={()=>setOffset(value=>value+1)}><ChevronLeft size={17}/></button>}
      <p>{board?periodLabel(board):'Loading scores…'}</p>
      {period!=='all'&&<button aria-label="Next period" disabled={loading||offset===0} onClick={()=>setOffset(value=>value-1)}><ChevronRight size={17}/></button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {board&&<>
      {!board.rows.some(row=>row.xp>0)&&<p className="board-empty">No XP earned for this selection yet.</p>}
      <ol className="board-list" aria-label="Rankings">
        {board.rows.map(row=><li className={'board-row'+(row.id===userId?' own':'')} key={row.id}>
          <span className={'board-rank'+(row.rank===1?' first':'')} aria-label={row.rank?'Rank '+row.rank:'Unranked'}>{row.rank??'—'}</span>
          <span className="friend-avatar" aria-hidden="true">{row.display_name[0].toUpperCase()}</span>
          <div className="board-member">
            <Link to={row.id===userId?'/profile':'/member/'+row.id}>{row.display_name}</Link>
            <p>{row.id===userId?'You · ':''}Level {row.level}</p>
          </div>
          <strong className="board-score"><Sparkles size={16} aria-hidden="true"/>{number.format(row.xp)} XP</strong>
        </li>)}
      </ol>
      {category&&<p className="board-note">Category rankings count habit and streak XP. Weekly and monthly goal bonuses appear in All categories.</p>}
    </>}
  </div>
}
