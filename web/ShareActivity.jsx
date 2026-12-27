import React,{useState} from 'react'
import {Share2} from 'lucide-react'
import {useNavigate} from 'react-router-dom'
import {activity,milestoneLevels} from './activity-service'

export default function ShareActivity({habitId,day,category}){
  const navigate=useNavigate()
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const levels=category?milestoneLevels.filter(level=>level<=category.longest_streak).reverse():[]
  if(category&&!levels.length)return null

  async function share(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const details={caption:form.get('caption'),visibility:form.get('visibility')}
    setBusy(true)
    setError('')
    try{
      const result=category
        ?await activity('share_milestone',{...details,categoryId:category.id,milestone:Number(form.get('milestone'))})
        :await activity('share_habit',{...details,habitId,day})
      navigate('/feed/'+result.id)
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }

  if(!open)return <button className="raised habit-share" type="button" onClick={()=>setOpen(true)}>
    <Share2 size={16}/> {category?'Share milestone':'Share check-in'}
  </button>

  return <form className="feed-composer" onSubmit={share}>
    <h3>{category?'Share a streak milestone':'Share your habit photo'}</h3>
    {category&&<label>Milestone<select name="milestone">{levels.map(level=><option key={level} value={level}>{level} scheduled days</option>)}</select></label>}
    <label>Caption <textarea name="caption" maxLength={500} rows={2} placeholder="Add a caption (optional)"/></label>
    <label>Who can see this?<select name="visibility">
      <option value="friends">Accepted friends</option><option value="private">Only me</option>
    </select></label>
    {!category&&<p>The post keeps a copy of this proof photo. You can change its audience or delete it from the feed.</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="feed-actions">
      <button className="raised accent" type="submit" disabled={busy}>Publish post</button>
      <button type="button" disabled={busy} onClick={()=>{setOpen(false);setError('')}}>Cancel</button>
    </div>
  </form>
}
