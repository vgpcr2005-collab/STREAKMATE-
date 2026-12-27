import {cloud} from './api'

const vapidKey=import.meta.env.VITE_VAPID_PUBLIC_KEY

export const pushAvailable=()=>!!(cloud&&vapidKey&&'serviceWorker' in navigator&&'PushManager' in window)

function decodeKey(value){
  const padded=value.padEnd(Math.ceil(value.length/4)*4,'=').replace(/-/g,'+').replace(/_/g,'/')
  return Uint8Array.from(atob(padded),character=>character.charCodeAt(0))
}

async function update(operation,payload){
  const {error}=await cloud.rpc('push_action',{operation,payload})
  if(error)throw Error(error.message)
}

export async function enablePush(){
  const registration=await navigator.serviceWorker.register('/planner-push.js')
  const ready=registration.active?registration:await navigator.serviceWorker.ready
  let subscription=await ready.pushManager.getSubscription()
  if(!subscription){
    subscription=await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(vapidKey)})
  }
  try{await update('subscribe',subscription.toJSON())}
  catch(error){await subscription.unsubscribe();throw error}
}

export async function disablePush(){
  if(!pushAvailable())return
  const registration=await navigator.serviceWorker.getRegistration('/')
  const subscription=await registration?.pushManager.getSubscription()
  if(subscription){
    try{await update('unsubscribe',{endpoint:subscription.endpoint})}
    finally{await subscription.unsubscribe()}
  }
}
