import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowLeft,Check,CheckCheck,ImagePlus,Send,Smile} from 'lucide-react'
import {chat,preparePhoto} from './chat-service'
import './direct-chat.css'

const imagePrefix='data:image/webp;base64,'
const time=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})

export function useChatRefresh(userId,subscribe){
  const [version,setVersion]=useState(0)
  useEffect(()=>{
    if(!userId)return
    const unsubscribe=subscribe(userId,()=>setVersion(value=>value+1))
    const refresh=()=>setVersion(value=>value+1)
    const timer=setInterval(refresh,10000)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      unsubscribe()
      clearInterval(timer)
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[userId,subscribe])
  return version
}

function ChatPhoto({peer,id}){
  const [src,setSrc]=useState('')
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let active=true
    chat('photo',{peer,cursor:id}).then(photo=>{
      if(active&&photo)setSrc(imagePrefix+photo)
    }).catch(()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },[peer,id])
  if(failed)return <p>Photo unavailable.</p>
  if(!src)return <p>Loading photo…</p>
  return <a href={src} download={'streakmate-photo-'+id+'.webp'} aria-label="Download shared photo">
    <img className="chat-photo" src={src} alt="Shared photo"/>
  </a>
}

function Thread({friend,version,userId}){
  const peer=friend.id
  const [pageCount,setPageCount]=useState(1)
  const [rows,setRows]=useState(null)
  const [hasEarlier,setHasEarlier]=useState(false)
  const [body,setBody]=useState('')
  const [photo,setPhoto]=useState('')
  const [emoji,setEmoji]=useState(false)
  const [pending,setPending]=useState(false)
  const [readingPhoto,setReadingPhoto]=useState(false)
  const [notice,setNotice]=useState('')
  const [revision,refresh]=useState(0)
  const fileInput=useRef(null)
  const messageList=useRef(null)
  const scrollMode=useRef({bottom:true})
  const draftKey=useRef(null)

  useEffect(()=>{
    let active=true
    async function loadHistory(){
      const batches=[]
      let cursor=null
      for(let index=0;index<pageCount&&active;index++){
        const batch=await chat('thread',{peer,cursor})
        batches.push(batch)
        if(batch.length<40)break
        cursor=batch[0].id
      }
      return batches
    }
    loadHistory().then(batches=>{
      if(!active)return
      const messages=batches.reverse().flat()
      const list=messageList.current
      if(list&&!scrollMode.current.prepend){
        scrollMode.current.bottom=list.scrollHeight-list.scrollTop-list.clientHeight<80
      }
      setRows(messages)
      setHasEarlier(batches[0].length===40)
    }).catch(error=>{if(active){setRows(null);setNotice(error.message)}})
    return ()=>{active=false}
  },[peer,version,revision,pageCount])

  useEffect(()=>{
    const list=messageList.current
    if(!rows||!list||document.visibilityState!=='visible'||!document.hasFocus())return
    let lastRead=0
    const observer=new IntersectionObserver(entries=>{
      if(document.visibilityState!=='visible'||!document.hasFocus())return
      const visible=entries.filter(entry=>entry.isIntersecting).map(entry=>Number(entry.target.dataset.unread))
      const cursor=Math.max(lastRead,...visible)
      if(cursor<=lastRead)return
      lastRead=cursor
      void chat('read',{peer,cursor}).catch(()=>{})
    },{root:list,threshold:.1})
    list.querySelectorAll('[data-unread]').forEach(node=>observer.observe(node))
    return ()=>observer.disconnect()
  },[rows,peer,version])

  useLayoutEffect(()=>{
    const list=messageList.current
    if(!list)return
    if(scrollMode.current.prepend){
      list.scrollTop=list.scrollHeight-scrollMode.current.height
      scrollMode.current.prepend=false
    }else if(scrollMode.current.bottom)list.scrollTop=list.scrollHeight
  },[rows])

  function older(){
    const list=messageList.current
    scrollMode.current={prepend:true,height:list.scrollHeight-list.scrollTop}
    setPageCount(previous=>previous+1)
  }

  async function choosePhoto(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    setReadingPhoto(true)
    setNotice('')
    try{
      setPhoto(await preparePhoto(file))
      draftKey.current=null
    }catch(error){setNotice(error.message)}
    finally{setReadingPhoto(false)}
  }

  async function send(event){
    event.preventDefault()
    if(pending||readingPhoto||(!body.trim()&&!photo))return
    setPending(true)
    setNotice('')
    draftKey.current??=crypto.randomUUID()
    try{
      await chat('send',{peer,body,photo:photo?photo.slice(imagePrefix.length):null,clientId:draftKey.current})
      setBody('')
      setPhoto('')
      draftKey.current=null
      if(messageList.current)messageList.current.scrollTop=messageList.current.scrollHeight
      refresh(value=>value+1)
    }catch(error){setNotice(error.message)}
    finally{setPending(false)}
  }

  async function manage(operation,id){
    if(operation==='delete'&&!window.confirm('Delete this message for both people?'))return
    try{
      await chat(operation,{peer,cursor:id})
      if(operation==='report')setNotice('Message reported.')
      refresh(value=>value+1)
    }catch(error){setNotice(error.message)}
  }

  return <div className="chat-shell">
    <header className="chat-header">
      <Link className="raised" to="/messages" aria-label="Back to conversations"><ArrowLeft size={18}/></Link>
      <div><h2>{friend.display_name}</h2><Link to={'/member/'+peer}>@{friend.username}</Link></div>
    </header>
    <div className="chat-log" ref={messageList} role="log" aria-label="Conversation">
      {hasEarlier&&rows?.length>0&&<button className="raised" onClick={older} disabled={scrollMode.current.prepend}>Load earlier messages</button>}
      {rows?.length===0&&<p className="chat-empty">Send the first message.</p>}
      {rows?.map(message=>{
        const own=message.sender===userId
        const Receipt=message.read_at?CheckCheck:Check
        return <article key={message.id} className={'chat-entry '+(own?'own':'')}
          data-unread={!own&&!message.read_at&&!message.deleted?message.id:undefined}>
          <div className="chat-bubble">
            {message.deleted?<em>Message deleted</em>:<>
              {message.has_photo&&<ChatPhoto peer={peer} id={message.id}/>}
              {message.body&&<div>{message.body}</div>}
            </>}
          </div>
          <div className="chat-meta">
            <time dateTime={message.sent_at}>{time.format(new Date(message.sent_at))}</time>
            {own&&!message.deleted&&<span className="chat-receipt" aria-label={message.read_at?'Read':'Sent'}><Receipt size={15}/>{message.read_at?'Read':'Sent'}</span>}
            {!message.deleted&&<details><summary aria-label="Message actions">⋯</summary>
              <button type="button" onClick={()=>manage(own?'delete':'report',message.id)}>{own?'Delete':'Report'}</button>
            </details>}
          </div>
        </article>
      })}
    </div>
    {notice&&<p className="chat-notice" role="status">{notice}</p>}
    {rows&&<form className="chat-composer" onSubmit={send}>
      {photo&&<div className="chat-preview"><img src={photo} alt="Photo ready to send"/>
        <button type="button" disabled={pending} onClick={()=>{setPhoto('');draftKey.current=null}}>Remove photo</button></div>}
      {emoji&&<div className="chat-emoji" aria-label="Emoji picker">
        {['😀','🔥','💪','🎉','❤️','👏','🙌','😂'].map(item=>
          <button type="button" key={item} disabled={pending||body.length+item.length>2000}
            onClick={()=>{setBody(body+item);draftKey.current=null;setEmoji(false)}}>{item}</button>)}
      </div>}
      <div className="chat-tools">
        <input type="file" hidden ref={fileInput} accept="image/jpeg,image/png,image/webp" onChange={choosePhoto}/>
        <button type="button" aria-label="Attach photo" disabled={pending||readingPhoto} onClick={()=>fileInput.current.click()}><ImagePlus size={19}/></button>
        <button type="button" aria-label="Emoji" aria-expanded={emoji} onClick={()=>setEmoji(!emoji)}><Smile size={19}/></button>
        <textarea aria-label="Message" rows={1} placeholder="Write a message…" value={body} disabled={pending} maxLength={2000}
          onChange={event=>{setBody(event.target.value);draftKey.current=null}}
          onKeyDown={event=>{
            if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){
              event.preventDefault()
              event.currentTarget.form.requestSubmit()
            }
          }}/>
        <button className="raised accent" aria-label="Send message" disabled={pending||readingPhoto||(!body.trim()&&!photo)}><Send size={18}/></button>
      </div>
    </form>}
  </div>
}

export default function DirectChat({peer,version,userId}){
  const [friends,setFriends]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    chat('inbox').then(result=>{if(active){setFriends(result);setError('')}})
      .catch(error=>{if(active){setFriends(null);setError(error.message)}})
    return ()=>{active=false}
  },[version,peer])
  if(error)return <p role="alert">{error}</p>
  if(!friends)return <p role="status">Loading messages…</p>
  const friend=friends.find(item=>item.id===peer)
  if(peer)return friend?<Thread key={peer} friend={friend} version={version} userId={userId}/>:
    <div><h2>Conversation unavailable</h2><p>Chat is available between accepted friends.</p><Link to="/messages">Back to messages</Link></div>
  return <div className="chat-inbox">
    <h2>Messages</h2>
    {friends.length===0&&<p>Chat becomes available when you <Link to="/explore">add a friend</Link>.</p>}
    {friends.map(item=><Link className="chat-contact" key={item.id} to={'/messages/'+item.id}>
      <span className="friend-avatar">{item.display_name[0].toUpperCase()}</span>
      <span className="chat-contact-text">
        <strong>{item.display_name}</strong>
        <span>{item.preview||'Start a conversation'}</span>
      </span>
      {item.unread>0&&<b className="chat-count" aria-label={item.unread+' unread'}>{item.unread}</b>}
    </Link>)}
  </div>
}
