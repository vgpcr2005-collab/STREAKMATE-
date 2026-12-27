self.addEventListener('push',event=>{
  let payload
  try{payload=event.data?.json()}catch{}
  const tag=typeof payload?.id==='string'?payload.id:'reminder'
  event.waitUntil(self.registration.showNotification('StreakMate reminder',{
    body:'You have a pending planner reminder. Open Alerts to view it.',
    tag:'streakmate-'+tag
  }))
})

self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil((async()=>{
    const target=new URL('/alerts',self.location.origin).href
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    const existing=windows.find(client=>new URL(client.url).origin===self.location.origin)
    if(existing){
      const navigated=await existing.navigate(target)
      if(navigated)return navigated.focus()
    }
    return self.clients.openWindow(target)
  })())
})
