import { timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const cronSecret=Deno.env.get('PLANNER_CRON_SECRET')
const supabaseUrl=Deno.env.get('SUPABASE_URL')
const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const subject=Deno.env.get('VAPID_SUBJECT')
const publicKey=Deno.env.get('VAPID_PUBLIC_KEY')
const privateKey=Deno.env.get('VAPID_PRIVATE_KEY')

function authorized(header:string|null){
  if(!header||!cronSecret||cronSecret.length<32)return false
  const received=Buffer.from(header)
  const expected=Buffer.from(cronSecret)
  return received.length===expected.length&&timingSafeEqual(received,expected)
}

function supportedEndpoint(endpoint:string){
  try{
    const url=new URL(endpoint)
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(
      ['fcm.googleapis.com','updates.push.services.mozilla.com'].includes(url.hostname)
      ||['.push.apple.com','.notify.windows.com','.push.services.mozilla.com'].some(suffix=>url.hostname.endsWith(suffix))
    )
  }catch{return false}
}

Deno.serve(async request=>{
  if(request.method!=='POST')return new Response(null,{status:405})
  if(!authorized(request.headers.get('x-cron-secret')))return new Response(null,{status:401})
  if(!supabaseUrl||!serviceKey||!subject||!publicKey||!privateKey)return new Response(null,{status:503})
  const client=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false}})
  webpush.setVapidDetails(subject,publicKey,privateKey)
  const {data,error}=await client.rpc('claim_planner_push')
  if(error)return new Response('Unable to claim deliveries.',{status:500})
  async function deliver(delivery:{endpoint:string,p256dh:string,auth_key:string,item_id:string,subscription_id:string}){
    let outcome='expired'
    if(supportedEndpoint(delivery.endpoint)){
      try{
        await webpush.sendNotification({endpoint:delivery.endpoint,keys:{p256dh:delivery.p256dh,auth:delivery.auth_key}},
          JSON.stringify({id:delivery.item_id}),{TTL:3600,timeout:3000})
        outcome='sent'
      }catch(error){
        const status=(error as {statusCode?:number}).statusCode
        outcome=status===404||status===410?'expired':'retry'
      }
    }
    if(outcome!=='retry')await client.rpc('finish_planner_push',{
      item:delivery.item_id,subscription:delivery.subscription_id,outcome
    })
  }
  const deliveries=data||[]
  for(let offset=0;offset<deliveries.length;offset+=8){
    await Promise.all(deliveries.slice(offset,offset+8).map(deliver))
  }
  return Response.json({processed:data?.length||0})
})
