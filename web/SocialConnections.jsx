import React,{useEffect,useState} from 'react'
import {NavLink} from 'react-router-dom'
import {BarChart3,Bell,CalendarDays,Ellipsis,Flag,Flame,ListTodo,MessageCircle,PanelsTopLeft,Search,Shield,Trophy,UserRound,Users,UserPlus} from 'lucide-react'
import {api} from './api'
import {chat} from './chat-service'
import {activity} from './activity-service'
import {challenge} from './challenge-service'
import {reminders,refreshReminders} from './planner-reminders'
import './connections.css'

const request=(operation,fields={})=>api('friends',{operation,...fields})
const mainTabs=[['today','Today',CalendarDays],['habits','Habits',Flame],['planner','Planner',ListTodo],['messages','Messages',MessageCircle]]
const extraTabs=[
 ['profile','Profile',UserRound],['analytics','Analytics',BarChart3],
 ['feed','Feed',PanelsTopLeft],['leaderboard','Rankings',Trophy],['challenges','Challenges',Flag],
 ['explore','Search',Search],['friends','Friends',Users],
 ['requests','Requests',UserPlus],['alerts','Alerts',Bell],['blocked','Blocked',Shield]
]
const actions={
 none:[['send','Add friend']],incoming:[['accept','Accept'],['reject','Decline']],
 outgoing:[['cancel','Cancel request']],friend:[['remove','Remove friend']],blocked:[['unblock','Unblock']]
}

export function FriendsNav({version,chatVersion,plannerUnread=0}){
 const [counts,setCounts]=useState({})
 const [unread,setUnread]=useState(0)
 const [activityUnread,setActivityUnread]=useState(0)
 const [challengeUnread,setChallengeUnread]=useState(0)
 const [more,setMore]=useState(false)
 useEffect(()=>{
   let active=true
   chat('unread').then(count=>{if(active)setUnread(count)}).catch(()=>{})
   return ()=>{active=false}
 },[chatVersion])
 useEffect(()=>{
   let active=true
   activity('unread').then(count=>{if(active)setActivityUnread(count)}).catch(()=>{})
   challenge('unread').then(count=>{if(active)setChallengeUnread(count)}).catch(()=>{})
   return ()=>{active=false}
 },[chatVersion,version])
 useEffect(()=>{
   let active=true
   const refresh=()=>request('summary').then(result=>{if(active)setCounts(result)}).catch(()=>{})
   refresh()
   const timer=setInterval(refresh,10000)
   window.addEventListener('focus',refresh)
   return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[version])
 const alerts=(counts.unread||0)+activityUnread+challengeUnread+plannerUnread
 function renderTab([route,label,Icon]){
     const count=route==='requests'?counts.pending:route==='alerts'?alerts:
       route==='messages'?unread:route==='challenges'?challengeUnread:0
     return <NavLink end className="raised" key={route} to={'/'+route} onClick={()=>setMore(false)}>
       <Icon size={15}/>{label}{count>0&&<b aria-label={count+' new'}>{count}</b>}
     </NavLink>
 }
 return <nav className="friend-nav" aria-label="Account and friends">
   {mainTabs.map(renderTab)}
   <button type="button" className="raised mobile-more" aria-expanded={more} aria-controls="secondary-nav"
     onClick={()=>setMore(!more)}><Ellipsis size={17}/> More{alerts>0&&<b aria-label={alerts+' alerts'}>{alerts}</b>}</button>
   <div id="secondary-nav" className={'secondary-nav'+(more?' expanded':'')}>{extraTabs.map(renderTab)}</div>
 </nav>
}

const activityLabels={
 habit:'shared a habit photo.',milestone:'shared a streak milestone.',
 like:'liked your post.',reaction:'reacted to your post.',comment:'commented on your post.'
}

export default function Friends({page,target,onChange,activityVersion,plannerAlerts=[]}){
 const [input,setInput]=useState('')
 const [term,setTerm]=useState('')
 const [people,setPeople]=useState([])
 const [loading,setLoading]=useState(true)
 const [pending,setPending]=useState(false)
 const [notice,setNotice]=useState('')
 const [version,refresh]=useState(0)
 const alertVersion=page==='alerts'?activityVersion:0
 useEffect(()=>{
   let current=true
   let photo
   setLoading(true)
   const operation=page==='explore'?'search':page
   if(operation==='search'&&!term){
     setPeople([])
     setLoading(false)
     return
   }
   const load=page==='alerts'
     ?Promise.all([request('alerts'),activity('alerts'),challenge('alerts')]).then(([friends,posts,invites])=>[...invites,...posts,...friends])
     :request(operation,{target,term})
   load.then(rows=>{
     if(!Array.isArray(rows))throw Error('Sign in again to manage friends.')
     photo=rows[0]?.photo
     if(current)setPeople(rows)
     else if(photo?.startsWith('blob:'))URL.revokeObjectURL(photo)
   }).catch(error=>{
     if(current){setPeople([]);setNotice(error.message)}
   }).finally(()=>{if(current)setLoading(false)})
   return ()=>{current=false;if(photo?.startsWith('blob:'))URL.revokeObjectURL(photo)}
 },[page,target,term,version,alertVersion])
 async function change(operation,person){
   if(['block','remove'].includes(operation)&&!window.confirm(operation==='block'
     ?'Block @'+person.username+' and remove any connection?'
     :'Remove @'+person.username+' from your friends?'))return
   setPending(true)
   setNotice('')
   try{
     if(operation==='seen'){
       await Promise.all([request('seen'),activity('seen'),challenge('seen'),reminders('seen')])
       refreshReminders()
     }
     else await request(operation,{target:person?.id})
     setNotice({send:'Request sent.',accept:'Friend added.',reject:'Request declined.',cancel:'Request canceled.',
       remove:'Friend removed.',block:'Member blocked.',unblock:'Member unblocked.',seen:'Alerts marked as read.'}[operation])
   }catch(error){setNotice(error.message)}
   finally{setPending(false);refresh(value=>value+1);onChange()}
 }
 const title={explore:'Find friends',friends:'Your friends',requests:'Friend requests',alerts:'Activity alerts',blocked:'Blocked members',member:'Member profile'}[page]
 const empty={explore:term?'No members match that search.':'Search by username or paste a member ID.',
   friends:'Your accepted friends will appear here.',requests:'No incoming or outgoing requests.',
   alerts:'No activity alerts yet.',blocked:'You have no blocked members.',member:'This profile is unavailable.'}[page]
 const alerts=page==='alerts'?[...plannerAlerts,...people]:people
 function card(person){
   const controls=[...actions[person.relationship]]
   if(person.relationship!=='blocked')controls.push(['block','Block'])
   return <article className="friend-card" key={person.id}>
     <div className="friend-person">
       <div className="friend-avatar">{person.photo?<img src={person.photo} alt=""/>:person.display_name[0].toUpperCase()}</div>
       <div>
         {page==='member'||page==='blocked'?<strong>{person.display_name}</strong>:
           <NavLink to={'/member/'+person.id}>{person.display_name}</NavLink>}
         <p>@{person.username}</p>
         {person.mutual>0&&<p>{person.mutual} mutual {person.mutual===1?'friend':'friends'}</p>}
       </div>
     </div>
     {page==='member'&&<p className="friend-bio">{person.visible?person.bio:'Profile details are shared with friends.'}</p>}
     <div className="friend-actions">
       {person.relationship==='friend'&&<NavLink className="raised accent" to={'/messages/'+person.id}>Message</NavLink>}
       {controls.map(([operation,label])=>
       <button disabled={pending||loading} type="button" key={operation}
         className={'raised '+(['send','accept'].includes(operation)?'accent':'')}
         onClick={()=>change(operation,person)}>{label}</button>)}</div>
   </article>
 }
 return <div className="social-pages">
   <h2>{title}</h2>
   {page==='explore'&&<form className="friend-search" onSubmit={event=>{
     event.preventDefault()
     setNotice('')
     setTerm(input.trim())
     refresh(value=>value+1)
   }}>
     <div className="field"><Search/><input aria-label="Username or member ID" placeholder="Username or member ID" value={input}
       onChange={event=>setInput(event.target.value)} required minLength={2} maxLength={80}/></div>
     <button className="raised accent">Search members</button>
   </form>}
   <div role="status" className="friend-status">{notice}</div>
   {loading?<p>Loading…</p>:alerts.length===0?<p className="friend-empty">{empty}</p>:page==='requests'?
     ['incoming','outgoing'].map(direction=><div className="friend-group" key={direction}>
       <h3>{direction==='incoming'?'Received':'Sent'}</h3>
       {people.some(person=>person.relationship===direction)?people.filter(person=>person.relationship===direction).map(card):<p>No {direction} requests.</p>}
     </div>):page==='alerts'?<div className="friend-group">
       {alerts.some(alert=>!alert.seen)&&<button className="raised" disabled={pending} onClick={()=>change('seen')}>Mark all as read</button>}
       {alerts.map(alert=>alert.due_at?<div className="friend-card" key={'planner-'+alert.id}>
         <div className="planner-alert-copy"><Bell size={17}/><strong>{alert.scope==='weekly'?'Weekly target pending':'Task reminder'}</strong>
           {!alert.seen&&<span aria-label="Unread">•</span>}</div>
         <p>{alert.title}{alert.scope==='weekly'?' · '+alert.progress+' / '+alert.target:''}</p>
         <NavLink to={'/planner?view='+alert.scope+'&offset='+alert.period_offset}>
           {alert.scope==='weekly'?'Open weekly target':'Open daily task'}
         </NavLink>
       </div>:<div className="friend-card" key={(alert.challenge_id?'challenge-':alert.post_id?'activity-':'friend-')+alert.id}>
         <p>{alert.seen?'':'• '}<strong>@{alert.username}</strong> {alert.challenge_id?'invited you to '+alert.title+'.':
           activityLabels[alert.kind]||(alert.kind==='request'?'sent you a friend request.':'accepted your friend request.')}</p>
         {alert.post_id&&<NavLink to={'/feed/'+alert.post_id}>View post</NavLink>}
         {alert.challenge_id&&<NavLink to={'/challenges/'+alert.challenge_id}>View challenge</NavLink>}
       </div>)}
     </div>:<div className="friend-group">{people.map(card)}</div>}
 </div>
}
