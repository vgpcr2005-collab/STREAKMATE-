import {useEffect,useState} from 'react'
import {api} from './api'
import {disablePush,enablePush,pushAvailable} from './push-reminders'

const refreshEvent='streakmate:planner-reminder-refresh'
const empty={unread:0,alerts:[]}
export const reminders=(operation,payload={})=>api('reminders',{operation,...payload})
export const refreshReminders=()=>window.dispatchEvent(new Event(refreshEvent))
export async function stopUserPush(userId){
  if(!userId||!pushAvailable())return
  localStorage.removeItem('streakmate:browser-reminders:'+userId)
  await disablePush().catch(()=>{})
}

export function usePlannerReminders(userId){
  const preference=userId?'streakmate:browser-reminders:'+userId:null
  const supported='Notification' in window&&window.isSecureContext
  const background=pushAvailable()
  const enabled=()=>supported&&Notification.permission==='granted'&&preference&&localStorage.getItem(preference)==='enabled'
  const [result,setResult]=useState(null)
  const [permissionNote,setPermissionNote]=useState('')
  const [browserEnabled,setBrowserEnabled]=useState(false)

  useEffect(()=>{
    if(!userId)return
    let active=true
    let running=false
    let rerun=false
    async function sync(){
      if(running){rerun=true;return}
      running=true
      try{
        const inbox=await reminders('inbox')
        if(!active)return
        setResult(previous=>previous?.userId===userId&&JSON.stringify(previous.inbox)===JSON.stringify(inbox)
          ?previous:{userId,inbox})
        const deliver=!!enabled()
        setBrowserEnabled(deliver)
        if(deliver&&!background&&inbox.unread>0){
          const due=await reminders('claim')
          if(active&&due.length&&enabled()){
            const one=due.length===1?due[0]:null
            const message=new Notification(
              one?(one.scope==='weekly'?'Weekly target pending':'Task reminder'):'StreakMate planner reminders',
              {body:one?one.title:due.length+' pending reminders. Open Alerts to view them.',tag:'streakmate-planner'}
            )
            message.onclick=()=>{window.focus();window.location.assign('/alerts');message.close()}
          }
        }
      }catch{
        // The next poll retries. Browser delivery can be unavailable while Alerts still work.
      }finally{
        running=false
        if(active&&rerun){rerun=false;void sync()}
      }
    }
    sync()
    const interval=setInterval(sync,15000)
    window.addEventListener(refreshEvent,sync)
    window.addEventListener('focus',sync)
    window.addEventListener('storage',sync)
    return ()=>{
      active=false
      clearInterval(interval)
      window.removeEventListener(refreshEvent,sync)
      window.removeEventListener('focus',sync)
      window.removeEventListener('storage',sync)
    }
  },[userId,preference,supported,background])

  async function toggleBrowser(){
    if(!supported||!preference)return
    if(enabled()){
      await disablePush().catch(()=>{})
      localStorage.removeItem(preference)
      setBrowserEnabled(false)
      setPermissionNote('Browser reminders are off.')
      return
    }
    try{
      const permission=await Notification.requestPermission()
      if(permission!=='granted'){
        setPermissionNote('Browser permission is off. Reminders will still appear in Alerts.')
        return
      }
      if(background)await enablePush()
      localStorage.setItem(preference,'enabled')
      setBrowserEnabled(true)
      setPermissionNote(background?'Push reminders are enabled on this browser.':'Browser reminders are on while StreakMate is open.')
      refreshReminders()
    }catch{
      setPermissionNote('Browser reminders are unavailable. Reminders will still appear in Alerts.')
    }
  }

  return {
    inbox:result&&result.userId===userId?result.inbox:empty,
    supported,background,browserEnabled,permissionNote,toggleBrowser
  }
}
