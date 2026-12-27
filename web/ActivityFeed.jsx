import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowLeft,Camera,Flame,Heart,LockKeyhole,MessageCircle,Users} from 'lucide-react'
import {activity} from './activity-service'
import './activity-feed.css'

const emoji=['🔥','💪','🎉','👏','❤️']
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})

function PostPhoto({postId}){
  const [source,setSource]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    activity('photo',{postId}).then(photo=>{
      if(active&&photo)setSource('data:image/webp;base64,'+photo)
    }).catch(()=>{if(active)setError('Photo unavailable.')})
    return ()=>{active=false}
  },[postId])
  if(error)return <p role="status">{error}</p>
  return source?<img className="feed-photo" src={source} alt="Shared habit photo"/>:<div className="feed-photo-loading" role="status">Loading photo…</div>
}

function CommentList({post,version,userId,onChange}){
  const [comments,setComments]=useState(null)
  const [older,setOlder]=useState([])
  const [body,setBody]=useState('')
  const [notice,setNotice]=useState('')
  const [pending,setPending]=useState(false)
  useEffect(()=>{
    let active=true
    activity('comments',{postId:post.id}).then(result=>{if(active)setComments(result)})
      .catch(error=>{if(active)setNotice(error.message)})
    return ()=>{active=false}
  },[post.id,post.comments,version])
  async function loadOlder(){
    const cursor=(older.at(-1)||comments.at(-1)).id
    setPending(true)
    try{
      const result=await activity('comments',{postId:post.id,cursor})
      if(result.length)setOlder(previous=>[...previous,...result])
      else setNotice('No earlier comments.')
    }catch(error){setNotice(error.message)}
    finally{setPending(false)}
  }
  async function change(operation,payload){
    setPending(true)
    setNotice('')
    try{
      await activity(operation,{postId:post.id,...payload})
      if(operation==='comment')setBody('')
      else setOlder(previous=>previous.filter(comment=>comment.id!==payload.commentId))
      onChange()
    }catch(error){setNotice(error.message)}
    finally{setPending(false)}
  }
  const shown=[...new Map([...(comments||[]),...older].map(comment=>[comment.id,comment])).values()]
  return <div className="feed-comments">
    {comments===null&&<p>Loading comments…</p>}
    {comments?.length===0&&<p>No comments yet.</p>}
    {shown.map(comment=><div key={comment.id} className="feed-comment">
      <div><strong>@{comment.username}</strong><p>{comment.body}</p></div>
      {(post.author===userId||comment.author===userId)&&<button type="button" disabled={pending}
        onClick={()=>change('delete_comment',{commentId:comment.id})} aria-label={'Delete comment by '+comment.username}>Delete</button>}
    </div>)}
    {comments?.length===30&&(older.length===0||older.length%30===0)&&<button disabled={pending} onClick={loadOlder}>Earlier comments</button>}
    <form className="feed-comment-form" onSubmit={event=>{
      event.preventDefault()
      if(body.trim())change('comment',{body})
    }}>
      <textarea aria-label="Comment" rows={1} placeholder="Write a comment…" maxLength={300} value={body} onChange={event=>setBody(event.target.value)}/>
      <button className="raised accent" disabled={pending||!body.trim()}>Post comment</button>
    </form>
    {notice&&<p role="status">{notice}</p>}
  </div>
}

function FeedPost({post,userId,version,onChange}){
  const [open,setOpen]=useState(false)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const owner=post.author===userId
  const privatePost=post.visibility==='private'
  const liked=post.my_votes.includes('like')
  const milestone=post.kind==='milestone'
  async function update(operation,payload={}){
    if(operation==='delete'&&!window.confirm('Delete this activity post?'))return
    setPending(true)
    setError('')
    try{await activity(operation,{postId:post.id,...payload});onChange()}
    catch(error){setError(error.message)}
    finally{setPending(false)}
  }
  return <article className="feed-post">
    <div className="feed-author">
      <div className="friend-avatar">{post.display_name[0].toUpperCase()}</div>
      <div>
        <Link to={owner?'/profile':'/member/'+post.author}>{post.display_name}</Link>
        <p><time dateTime={post.created_at}>{dateFormat.format(new Date(post.created_at))}</time></p>
      </div>
      {owner&&<span className="feed-audience">{privatePost?<LockKeyhole size={15}/>:<Users size={15}/>}
        {privatePost?'Only me':'Friends'}</span>}
    </div>
    {milestone?<div className="feed-milestone"><div className="feed-flame"><Flame size={36} fill="#ff9b56"/></div>
      <div><h3>{post.milestone}-day streak</h3><p>{post.label}</p></div>
    </div>:<><h3 className="feed-habit-label"><Camera size={17}/>{post.label}</h3><PostPhoto postId={post.id}/></>}
    {post.caption&&<p className="feed-caption">{post.caption}</p>}
    <div className="feed-actions" aria-label="Post interactions">
      <button className={liked?'raised accent':'raised'} aria-pressed={liked} disabled={pending}
        onClick={()=>update('like',{enabled:!liked})}><Heart size={17} fill={liked?'currentColor':'none'}/> Like{post.votes.like>0?' '+post.votes.like:''}</button>
      <button className="raised" aria-expanded={open} onClick={()=>setOpen(!open)}><MessageCircle size={16}/> Comments {post.comments}</button>
      <div className="feed-reactions" aria-label="Emoji reactions">{emoji.map(symbol=>{
        const enabled=post.my_votes.includes(symbol)
        return <button key={symbol} type="button" className={enabled?'raised accent':'raised'} disabled={pending}
          aria-pressed={enabled} aria-label={'React '+symbol} onClick={()=>update('react',{emoji:symbol,enabled:!enabled})}>
          {symbol}{post.votes[symbol]>0?' '+post.votes[symbol]:''}
        </button>
      })}</div>
    </div>
    {open&&<CommentList post={post} userId={userId} version={version} onChange={onChange}/>}
    {owner&&<details className="feed-manage"><summary>Manage post</summary>
      <div className="feed-actions">
        <button disabled={pending} onClick={()=>update('visibility',{visibility:privatePost?'friends':'private'})}>
          {privatePost?'Share with friends':'Make private'}</button>
        <button disabled={pending} onClick={()=>update('delete')}>Delete post</button>
      </div>
    </details>}
    {error&&<p role="alert">{error}</p>}
  </article>
}

export default function ActivityFeed({postId,userId,version,onChange}){
  const [posts,setPosts]=useState(null)
  const [error,setError]=useState('')
  const [pages,setPages]=useState(1)
  const [revision,refresh]=useState(0)
  const [more,setMore]=useState(false)
  const [loading,setLoading]=useState(false)
  useEffect(()=>{
    let active=true
    if(postId&&!/^\d+$/.test(postId)){setPosts([]);return}
    async function load(){
      setLoading(true)
      try{
        const all=[]
        let batch=[]
        for(let index=0;index<(postId?1:pages)&&active;index++){
          batch=postId?await activity('post',{postId}):await activity('list',{cursor:all.at(-1)?.id})
          all.push(...batch)
          if(batch.length<15)break
        }
        if(active){setPosts(all);setMore(!postId&&batch.length===15);setError('')}
      }catch(error){if(active){setError(error.message);setPosts(null)}}
      finally{if(active)setLoading(false)}
    }
    load()
    return ()=>{active=false}
  },[postId,pages,revision,version])
  return <div className="feed-page">
    <div className="feed-heading">
      <div>
        <h2>{postId?'Activity post':'Friends activity'}</h2>
        {!postId&&<p>Photos and streak milestones from your friends.</p>}
      </div>
      {postId?<Link className="raised" to="/feed"><ArrowLeft size={17}/> Feed</Link>:
        <Link className="raised accent" to="/habits">Share from Habits</Link>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!posts&&!error&&<p role="status">Loading activity…</p>}
    {posts?.length===0&&<p className="feed-empty">{postId?'This post is unavailable.':'Shared check-ins and milestones will appear here.'}</p>}
    {posts?.map(post=><FeedPost key={post.id} post={post} userId={userId} version={version} onChange={()=>{
      refresh(value=>value+1)
      onChange()
    }}/>)}
    {more&&<button className="raised" disabled={loading} onClick={()=>setPages(value=>value+1)}>Load earlier posts</button>}
  </div>
}
