import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Link,useLocation,useNavigate} from 'react-router-dom'
import {ArrowRight,Eye,EyeOff,Mail,LockKeyhole,Camera,LogOut,ShieldCheck,Flame} from 'lucide-react'
import {api,cloud,portrait} from './api'
import Hero,{parallax} from './Hero'
import './style.css'
import Emblem from './Emblem'
import Friends,{FriendsNav} from './SocialConnections.jsx'
import DirectChat,{useChatRefresh} from './DirectChat.jsx'
import {subscribeToChat} from './chat-service'
import HabitTracker from './HabitTracker.jsx'
import ActivityFeed from './ActivityFeed.jsx'
import {Leaderboard,ProfileProgress,ProgressCenter} from './ProgressCenter.jsx'
import GroupChallenges from './GroupChallenges.jsx'
import HabitAnalytics from './HabitAnalytics.jsx'
import TaskPlanner from './TaskPlanner.jsx'
import {stopUserPush,usePlannerReminders} from './planner-reminders'
import TodayDashboard from './TodayDashboard.jsx'

import {useStudio,StudioBar,Focus,Rewards} from './Studio.jsx'
import Circle from './FriendCircle.jsx'
import Adventure,{AdventureLinks,BondReminder} from './Adventure'
import {Goals,Memories} from './LifePages'
import {SkyWeather,SkyBackdrop} from './SkyWeather'
const adventures=['world','pet','bonds','arcade','memories','goals']
const signedInRoutes=[...adventures,'focus','circle','rewards','today','explore','friends','requests','blocked','alerts','member','messages','habits',
 'feed','progress','leaderboard','challenges','analytics','planner']

function Brand(){return <div className="flex items-center gap-2 font-black tracking-tight text-2xl"><Flame size={36} fill="#ffab72" color="#fff1d8"/>STREAKMATE</div>}
function App(){
 const nav=useNavigate(),location=useLocation(),path=location.pathname.slice(1)
 const [data,set]=useState({}),[busy,wait]=useState(true),[notice,say]=useState(''),[show,reveal]=useState(false),[photo,pick]=useState('')
 const {user,profile:p}=data
 const [route,target]=path.split('/')
 const studio=useStudio(p?.id)
 const social=!!p&&(!route||signedInRoutes.includes(route))
 const chatVersion=useChatRefresh(p?.id,subscribeToChat)
 const plannerNotifications=usePlannerReminders(p?.id)
 const [friendVersion,updateFriends]=useState(0)
 const page=path==='reset'?'reset':user?(!p||path==='edit'?'edit':social?(route||'today'):'profile'):['signup','forgot'].includes(path)?path:'login'
 const signup=page==='signup',forgot=page==='forgot',reset=page==='reset',editing=page==='edit'
 const go=(url,msg='')=>{nav('/'+url,{replace:true});say(msg);pick('');reveal(false)}
 async function run(fn){wait(true);say('');try{await fn()}catch(e){say(e.message)}finally{wait(false)}}
 useEffect(()=>{run(async()=>set(await api('session')))
 const listener=cloud?.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')set({})})
 return ()=>listener?.data.subscription.unsubscribe()},[])
 useEffect(()=>{if(p&&!route)nav('/today',{replace:true})},[p,route,nav])
 async function submit(e){
 e.preventDefault()
 const fields=Object.fromEntries(new FormData(e.currentTarget))
 fields.email=fields.email?.trim().toLowerCase()
 if(editing){fields.private=!!fields.private;fields.display_name=fields.display_name.trim();fields.username=fields.username.toLowerCase()}
 run(async()=>{
 const result=await api(editing?'save':page,editing?{profile:fields,photo}:{...fields,code:location.hash.slice(1)})
 if(forgot)return go('',cloud?'Check your email for a reset link.':'If registered, your link is in the local server terminal.')
 set(result)
 if(reset)return go('','Password updated. Sign in again.')
 if(result.verify)return go('','Confirm your email, then sign in.')
 go(result.profile?(editing&&p?'profile':'today'):'edit')
 })
 }
 const logout=()=>run(async()=>{await stopUserPush(user?.id);await api('logout');set({});go('')})
 const avatar=<div className="avatar">{photo||data.photo?<img src={photo||data.photo} alt="Profile"/>:(p?.display_name||user?.email)?.[0]?.toUpperCase()}</div>
 if(page==='pet')return <main className="teddy-page"><Adventure key={p.id} id={p.id} page="pet"/></main>
 return <main className={social?'social-layout'+(page==='messages'?' chat-layout':''):undefined} onPointerMove={parallax}>
 <aside>{p?<><SkyBackdrop id={p.id}><Hero/></SkyBackdrop><SkyWeather id={p.id}/></>:<Hero/>}<div className="relative"><Brand/><h1>Build habits.<br/>Share progress.<br/><span>Grow together.</span></h1></div></aside>
 <section><div key={page} className={'panel w-full '+(social?'max-w-[680px]':'max-w-[408px]')}>
 <div className="mobile mb-10"><Brand/></div>
 {(social||page==='profile')&&<StudioBar state={studio}/>}
 {(social||page==='profile')&&<FriendsNav version={friendVersion} chatVersion={chatVersion} plannerUnread={plannerNotifications.inbox.unread}/>}
 {social&&adventures.includes(page)&&<AdventureLinks page={page}/>}
 {social&&<BondReminder id={p.id}/>}
 {page==='goals'?<Goals key={p.id}/>:page==='memories'?<Memories key={p.id}/>:adventures.includes(page)?<Adventure key={path+p.id} id={p.id} peer={page==='world'?target:null} page={page}/>:page==='focus'?<Focus state={studio}/>:page==='circle'?<Circle id={p.id} state={studio}/>:page==='rewards'?<Rewards state={studio}/>:page==='today'?<TodayDashboard id={p.id} name={p.display_name} inbox={plannerNotifications.inbox} version={chatVersion}/>:page==='planner'?<TaskPlanner key={location.search} notifications={plannerNotifications}/>:page==='analytics'?<HabitAnalytics/>:page==='challenges'?<GroupChallenges key={path} challengeId={target} userId={user.id} version={chatVersion} onChange={()=>updateFriends(value=>value+1)}/>:page==='progress'?<ProgressCenter/>:page==='leaderboard'?<Leaderboard userId={user.id}/>:page==='feed'?<ActivityFeed key={path} postId={target} userId={user.id} version={chatVersion} onChange={()=>updateFriends(value=>value+1)}/>:page==='habits'?<HabitTracker/>:page==='messages'?<DirectChat peer={target} version={chatVersion} userId={user.id}/>:social?<Friends key={path} page={page} target={target} activityVersion={chatVersion} plannerAlerts={plannerNotifications.inbox.alerts} onChange={()=>updateFriends(value=>value+1)}/>:page==='profile'?<>
 <div className="flex items-center justify-between mb-7">{avatar}<button onClick={logout} className="flex items-center gap-2"><LogOut size={17}/> Sign out</button></div>
 <h2>{p.display_name}</h2><p>@{p.username}</p>
 <ProfileProgress/>
 <div className="whitespace-pre-wrap my-6">{p.bio}</div>
 <div className="box"><ShieldCheck size={19}/>{p.private?'Private profile':'Visible to members'}</div>
 <p className="my-5 text-sm">{user.email}<br/>ID {user.id}</p>
 <button className="primary" onClick={()=>go('edit')}>Edit profile</button>
 </>:<>
 {!editing&&<Emblem page={page}/>}<h2>{{login:'Welcome back',signup:'Create account',forgot:'Forgot password?',reset:'New password',edit:p?'Edit profile':'Set up your profile'}[page]}</h2>
 <p>{{login:'Sign in to continue your streak.',signup:'Start building habits with your friends.',forgot:'Enter your account email to request a reset link.',reset:'Choose a new password for your account.',edit:'Choose how other members see you.'}[page]}</p>
 <form key={page} onSubmit={submit} className="mt-8 grid gap-5">
 {editing?<>
 <label className="flex items-center gap-4 cursor-pointer">{avatar}<Camera size={18}/>Change photo<input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files[0];if(f)run(async()=>pick(await portrait(f)))}}/></label>
 <label>Display name<input required name="display_name" maxLength={50} defaultValue={p?.display_name||user.user_metadata?.full_name}/></label>
 <label>Username<input required name="username" pattern="[a-zA-Z0-9_]{3,24}" title="3â€“24 letters, numbers or underscores" defaultValue={p?.username}/></label>
 <label>Bio<textarea name="bio" maxLength={180} defaultValue={p?.bio}/></label>
 <label><input type="checkbox" name="private" defaultChecked={p?.private??true}/> Private profile</label>
 </>:<>
 {!reset&&<label>Email address<div className="field"><Mail/><input type="email" autoComplete="email" required name="email" placeholder="you@example.com"/></div></label>}
 {!forgot&&<label><div className="flex justify-between">{reset?'New password':'Password'}{page==='login'&&<Link to="/forgot">Forgot password?</Link>}</div><div className="field"><LockKeyhole/><input required autoComplete={signup||reset?'new-password':'current-password'} name="password" minLength={8} maxLength={128} type={show?'text':'password'} placeholder={signup||reset?'At least 8 characters':'Enter your password'}/><button type="button" aria-label="Toggle password" onClick={()=>reveal(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></label>}
 </>}
 <button disabled={busy} className="primary">{busy?'Please wait...':{login:'Sign in',signup:'Create account',forgot:'Send reset link',reset:'Update password',edit:'Save profile'}[page]}<ArrowRight size={19}/></button>
 </form>
 {editing?<button className="mt-5" onClick={p?()=>go('profile'):logout}>{p?'Cancel':'Sign out'}</button>:<>
 {cloud&&!forgot&&!reset&&<><div className="divider">or</div><button type="button" disabled={busy} className="box w-full justify-center"
 onClick={()=>run(()=>api('google'))}>{signup?'Sign up with Google':'Sign in with Google'}</button></>}
 <p className="text-center mt-8 text-sm">{signup?'Already have an account? ':forgot||reset?'':'New to Streakmate? '}<Link onClick={()=>{say('');reveal(false)}} to={page==='login'?'/signup':'/'}>{page==='login'?'Create account':signup?'Sign in':'Back to sign in'}</Link></p></>}
 </>}
 {notice&&<div role="alert" className="mt-5 text-orange-200 text-sm">{notice}</div>}
 </div></section></main>
}
createRoot(document.getElementById('root')).render(<BrowserRouter><App/></BrowserRouter>)

