import React,{useEffect,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {ArrowLeft,Check,Flag,Flame,ImagePlus,Plus,Target,Trophy,UserPlus,Users} from 'lucide-react'
import {api} from './api'
import {challenge} from './challenge-service'
import {preparePhoto} from './chat-service'
import './group-challenges.css'

const dates=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
const date=value=>new Date(value+'T00:00:00Z')
const status=group=>group.today<group.starts_on?'Upcoming':group.ends_on&&group.today>group.ends_on?'Ended':'Active'
const dayLabel=count=>count===1?'day':'days'
const photoPrefix='data:image/webp;base64,'

function ChallengeForm({onCancel}){
  const navigate=useNavigate()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(event){
    event.preventDefault()
    const values=Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try{
      const result=await challenge('create',values)
      navigate('/challenges/'+result.id)
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <form className="challenge-card challenge-form" onSubmit={submit}>
    <h3>New challenge</h3>
    <label>Challenge name<input autoFocus name="title" maxLength={64} required placeholder="Morning walk"/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="challenge-actions">
      <button type="submit" className="raised accent" disabled={busy}>Create challenge</button>
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  </form>
}

function ChallengeProof({challengeId,day,memberId}){
  const [src,setSrc]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function toggle(){
    if(src){setSrc('');return}
    setBusy(true)
    setError('')
    try{setSrc(photoPrefix+await challenge('proof',{challengeId,day,memberId}))}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <div className="challenge-proof">
    <button type="button" disabled={busy} onClick={toggle}>{src?'Hide photo':'View photo'}</button>
    {src&&<img src={src} alt="Challenge check-in photo"/>}
    {error&&<p role="alert">{error}</p>}
  </div>
}

function ChallengeCard({group,today,onChange}){
  const invited=group.state==='invited'
  const active=status({...group,today})==='Active'
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function tick(){
    setBusy(true)
    setError('')
    try{await challenge('tick',{challengeId:group.id,day:today});onChange()}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <article className="challenge-card">
    <div className="challenge-title">
      <h3><Link to={'/challenges/'+group.id}>{group.title}</Link></h3>
      {invited||!active?<span className="challenge-state">{invited?'Invited':status({...group,today})}</span>:
        <button type="button" className={group.ticked_today?'raised challenge-ticked':'raised accent'}
          disabled={busy||group.ticked_today} onClick={tick}>
          {group.ticked_today?<Check size={18}/>:<Flame className="challenge-tick-flame" size={18} aria-hidden="true"/>}
          {group.ticked_today?'Done today':'Tick today'}
        </button>}
    </div>
    {invited?<p>Invited by @{group.organizer_name}</p>:
      <p className="challenge-inline"><Flame size={17}/> {group.current_streak} {dayLabel(group.current_streak)} in a row · {group.days} {dayLabel(group.days)} completed</p>}
    <Link className="raised challenge-link" to={'/challenges/'+group.id}>{invited?'View invitation':'Open challenge'}</Link>
    {error&&<p role="alert">{error}</p>}
  </article>
}

function DailyCheckin({group,mine,onChange}){
  const [photo,setPhoto]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [preparing,setPreparing]=useState(false)
  async function choosePhoto(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    setPreparing(true)
    setNotice('')
    try{setPhoto(await preparePhoto(file))}
    catch(error){setNotice(error.message)}
    finally{setPreparing(false)}
  }
  async function save(operation){
    setBusy(true)
    setNotice('')
    try{
      await challenge(operation,{challengeId:group.id,day:group.today,photo:photo?photo.slice(photoPrefix.length):null})
      setPhoto('')
      onChange()
    }catch(error){setNotice(error.message)}
    finally{setBusy(false)}
  }
  return <div className="challenge-card">
    <div className="challenge-title">
      <div><h3>{mine.ticked_today?'Done today':'Today’s check-in'}</h3><p>{dates.format(date(group.today))}</p></div>
      {!mine.ticked_today&&<button type="button" className="raised accent" disabled={busy||preparing}
        onClick={()=>save('tick')}><Flame className="challenge-tick-flame" size={18} aria-hidden="true"/> Tick today</button>}
      {mine.ticked_today&&<span className="challenge-done"><Check size={19}/> Done</span>}
    </div>
    <div className="challenge-actions">
      <label className="raised habit-file"><ImagePlus size={17}/>{mine.has_photo?'Replace photo':'Add photo (optional)'}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} disabled={busy||preparing}/>
      </label>
      {photo&&mine.ticked_today&&<button type="button" className="raised accent" disabled={busy} onClick={()=>save('tick')}>Save photo</button>}
      {mine.manual_tick&&<button type="button" disabled={busy||preparing} onClick={()=>save('untick')}>Undo tick</button>}
    </div>
    <p>Photos are visible to joined challenge members.</p>
    {photo&&<div className="challenge-proof"><img src={photo} alt="Selected challenge photo"/>
      <button type="button" onClick={()=>setPhoto('')} disabled={busy}>Discard photo</button></div>}
    {notice&&<p role="alert">{notice}</p>}
  </div>
}

function InviteFriends({group,onChange}){
  const [friends,setFriends]=useState([])
  const [selected,setSelected]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    let active=true
    api('friends',{operation:'friends'}).then(rows=>{if(active)setFriends(rows)})
      .catch(error=>{if(active)setNotice(error.message)})
    return ()=>{active=false}
  },[])
  const available=friends.filter(friend=>!group.invites.some(person=>person.id===friend.id)
    && !group.scores.some(person=>person.id===friend.id))
  async function send(operation,memberId){
    setNotice('')
    setBusy(true)
    try{
      await challenge(operation,{challengeId:group.id,memberId})
      setNotice(operation==='invite'?'Invitation sent.':'Invitation cancelled.')
      setSelected('')
      onChange()
    }catch(error){setNotice(error.message)}
    finally{setBusy(false)}
  }
  return <div className="challenge-card">
    <h3>Invite friends</h3>
    {available.length>0?<form className="challenge-invite" onSubmit={event=>{
      event.preventDefault()
      if(selected)send('invite',selected)
    }}>
      <label>Friend<select value={selected} onChange={event=>setSelected(event.target.value)} required>
        <option value="">Choose a friend</option>
        {available.map(friend=><option key={friend.id} value={friend.id}>{friend.display_name} (@{friend.username})</option>)}
      </select></label>
      <button className="raised accent" disabled={busy||!selected}><UserPlus size={16}/> Send invitation</button>
    </form>:<p>There are no other accepted friends to invite.</p>}
    {group.invites.length>0&&<div className="challenge-pending">
      <h4>Pending invitations</h4>
      {group.invites.map(person=><div className="challenge-title" key={person.id}>
        <span>@{person.username}</span>
        <button type="button" disabled={busy} onClick={()=>send('cancel_invite',person.id)}>Cancel invitation</button>
      </div>)}
    </div>}
    {notice&&<p role="status">{notice}</p>}
  </div>
}

function ChallengeDetail({group,userId,onChange}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const navigate=useNavigate()
  const invited=group.state==='invited'
  const organizer=group.organizer===userId
  const ended=status(group)==='Ended'
  const mine=group.scores.find(row=>row.id===userId)
  async function update(operation){
    if(operation==='leave'&&!window.confirm('Leave this challenge and remove your score from its leaderboard?'))return
    setBusy(true)
    setError('')
    try{
      await challenge(operation,{challengeId:group.id})
      if(operation==='join')onChange()
      else navigate('/challenges')
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <>
    <Link className="raised challenge-link" to="/challenges"><ArrowLeft size={16}/> Challenges</Link>
    <div className="challenge-hero">
      <div className="challenge-emblem" aria-hidden="true"><Flag size={31} fill="#ffd6a0"/></div>
      <div>
        <span className="challenge-state">{status(group)}</span>
        <h2>{group.title}</h2>
        <p>Hosted by @{group.organizer_name}</p>
      </div>
    </div>
    {group.description&&<p className="challenge-description">{group.description}</p>}
    {invited?<div className="challenge-card">
      <h3>You're invited</h3>
      {ended?<p>This challenge has ended.</p>:<p>Join to tick off each day and share your streak with the group.</p>}
      <div className="challenge-actions">
        {!ended&&<button className="raised accent" disabled={busy} onClick={()=>update('join')}>Join challenge</button>}
        <button disabled={busy} onClick={()=>update('decline')}>Decline invitation</button>
      </div>
    </div>:<>
      {mine&&status(group)==='Active'&&<DailyCheckin key={group.today} group={group} mine={mine} onChange={onChange}/>}
      {mine&&<div className="challenge-card">
        <h3 className="challenge-inline"><Flame size={19}/> Your streak</h3>
        <div className="challenge-stats">
          <div><strong>{mine.current_streak}</strong><span>In a row</span></div>
          <div><strong>{mine.days}</strong><span>Days completed</span></div>
          <div><strong>{mine.longest_streak}</strong><span>Best streak</span></div>
        </div>
        {group.history.length>0&&<div className="challenge-history" aria-label="Recent check-ins">
          {group.history.map(entry=><div key={entry.day}>
            <span className={entry.ticked?'challenge-history-done':''}
              aria-label={dates.format(date(entry.day))+': '+(entry.ticked?'Done':entry.day===group.today?'Open':'Missed')}>
              {entry.ticked?<Check size={18}/>:entry.day===group.today?'○':'—'}
            </span>
            <small>{new Intl.DateTimeFormat(undefined,{weekday:'short',timeZone:'UTC'}).format(date(entry.day))}</small>
            {entry.has_photo&&<ChallengeProof challengeId={group.id} day={entry.day} memberId={userId}/>}
          </div>)}
        </div>}
      </div>}
      {organizer&&!ended&&<InviteFriends group={group} onChange={onChange}/>}
      <div className="challenge-card">
        <h3 className="challenge-inline"><Trophy size={19}/> Challenge leaderboard</h3>
        <p>Ranked by completed days since joining.</p>
        <ol className="challenge-scores" aria-label="Challenge leaderboard">
          {group.scores.map(person=><li key={person.id} className={person.id===userId?'own':''}>
            <span className="challenge-rank" aria-label={person.rank?'Rank '+person.rank:'Unranked'}>{person.rank??'—'}</span>
            <span className="friend-avatar" aria-hidden="true">{person.display_name[0].toUpperCase()}</span>
            <div className="challenge-person"><strong>{person.display_name}</strong><p>{person.id===userId?'You':'@'+person.username}</p></div>
            <strong className="challenge-days">{person.days} {dayLabel(person.days)}</strong>
            {person.id!==userId&&person.has_photo&&<ChallengeProof challengeId={group.id} day={group.today} memberId={person.id}/>}
          </li>)}
        </ol>
      </div>
      {!organizer&&!ended&&<button className="challenge-link" disabled={busy} onClick={()=>update('leave')}>Leave challenge</button>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </>
}

export default function GroupChallenges({challengeId,userId,version,onChange}){
  const [data,setData]=useState(null)
  const [revision,refresh]=useState(0)
  const [error,setError]=useState('')
  const [creating,setCreating]=useState(false)

  useEffect(()=>{
    let active=true
    const work=challengeId?challenge('detail',{challengeId}):challenge('list')
    work.then(result=>{if(active){setData(result);setError('')}})
      .catch(error=>{if(active){setData(null);setError(error.message)}})
    return ()=>{active=false}
  },[challengeId,revision,version])

  function updated(){
    refresh(value=>value+1)
    onChange()
  }

  return <div className="challenge-page">
    {error&&<p role="alert">{error} {challengeId&&<Link to="/challenges">Back to challenges</Link>}</p>}
    {!data&&!error&&<p role="status">Loading challenges…</p>}
    {data&&challengeId&&<ChallengeDetail group={data} userId={userId} onChange={updated}/>}
    {data&&!challengeId&&<>
      <div className="challenge-title">
        <div><h2>Group challenges</h2><p>Tick off the day and keep your streak going with friends.</p></div>
        {!creating&&<button className="raised accent" onClick={()=>setCreating(true)}><Plus size={17}/> New challenge</button>}
      </div>
      {creating&&<ChallengeForm onCancel={()=>setCreating(false)}/>}
      {data.challenges.length===0&&!creating&&<div className="challenge-card challenge-empty"><Users size={22}/>
        <p>Create a challenge, then invite your friends.</p></div>}
      {data.challenges.some(group=>group.state==='invited')&&<>
        <h3 className="challenge-inline"><Users size={18}/> Invitations</h3>
        {data.challenges.filter(group=>group.state==='invited').map(group=><ChallengeCard key={group.id} group={group} today={data.today} onChange={updated}/>)}
      </>}
      {data.challenges.some(group=>group.state==='joined')&&<>
        <h3 className="challenge-inline"><Target size={18}/> My challenges</h3>
        {data.challenges.filter(group=>group.state==='joined').map(group=><ChallengeCard key={group.id} group={group} today={data.today} onChange={updated}/>)}
      </>}
    </>}
  </div>
}
