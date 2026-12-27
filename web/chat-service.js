import {api,cloud} from './api'

export const chat=(operation,payload={})=>api('chat',{operation,...payload})

export function subscribeToChat(userId,refresh){
  if(!cloud){
    const events=new EventSource('/api/chat-events')
    events.onmessage=refresh
    return ()=>events.close()
  }
  const channel=cloud.channel('direct-messages-'+userId)
  for(const column of ['sender','recipient']){
    channel.on('postgres_changes',{
      schema:'public',table:'chat_messages',event:'*',filter:column+'=eq.'+userId
    },refresh)
  }
  channel.on('postgres_changes',{
    schema:'public',table:'activity_alerts',event:'*',filter:'recipient=eq.'+userId
  },refresh)
  channel.on('postgres_changes',{
    schema:'public',table:'challenge_members',event:'*',filter:'member=eq.'+userId
  },refresh)
  channel.subscribe(status=>{if(status==='SUBSCRIBED')refresh()})
  return ()=>{void cloud.removeChannel(channel)}
}

export async function preparePhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){
    throw Error('Choose a JPG, PNG, or WebP photo under 5 MB.')
  }
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error('This photo could not be opened.')})
  try{
    if(bitmap.width*bitmap.height>24000000)throw Error('Choose a photo under 24 megapixels.')
    const canvas=document.createElement('canvas')
    let maxSide=1024
    while(maxSide>=512){
      const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height))
      canvas.width=Math.max(1,Math.round(bitmap.width*scale))
      canvas.height=Math.max(1,Math.round(bitmap.height*scale))
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/webp',.82)
      if(data.startsWith('data:image/webp;base64,')&&data.length<550000)return data
      maxSide-=256
    }
    throw Error('This photo could not be compressed.')
  }finally{bitmap.close()}
}
