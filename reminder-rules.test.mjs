import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'

const db=new PGlite()
const owner='10000000-0000-0000-0000-000000000001'
const other='10000000-0000-0000-0000-000000000002'
const date='2026-12-27'
try{
  await db.exec(`create schema auth; create role anon; create role authenticated;
    create function auth.uid() returns uuid language sql as $$select current_setting('reminder_test.uid')::uuid$$;
    create table public.profiles(id uuid primary key);
    create table public.habit_preferences(owner uuid primary key,timezone text not null);
    insert into profiles values('${owner}'),('${other}');
    insert into habit_preferences values('${owner}','Asia/Kolkata');`)
  for(const file of ['planner.sql','planner-reminders.sql']){
    await db.exec(readFileSync(file,'utf8').replaceAll('statement_timestamp()',"(current_setting('reminder_test.clock')::timestamptz)"))
  }
  await db.exec(`set role authenticated; set reminder_test.uid='${owner}'; set reminder_test.clock='2026-12-27T11:45:00Z'`)
  async function call(method,operation,payload={}){
    const statement=method==='planner'?'select planner_action($1,$2::jsonb) as data':'select reminder_action($1,$2::jsonb) as data'
    const result=await db.query(statement,[operation,JSON.stringify(payload)])
    return result.rows[0].data
  }
  const daily=await call('planner','create',{title:'Email draft',startsOn:date,reminderTime:'17:30'})
  const done=await call('planner','create',{title:'Finish already',startsOn:date,reminderTime:'17:30'})
  await call('planner','tick',{id:done.id,checked:true})
  const weekly=await call('planner','create',{scope:'weekly',startsOn:'2026-12-21',title:'Read 3 chapters',target:3})
  await call('planner','step',{id:weekly.id,delta:1})
  assert.equal((await call('reminders','inbox')).unread,0)
  await db.exec("set reminder_test.clock='2026-12-27T12:00:00Z'")
  let inbox=await call('reminders','inbox')
  assert.equal(inbox.unread,1)
  assert.equal(inbox.alerts[0].id,daily.id)
  assert.equal((await call('reminders','inbox')).alerts.length,1)
  assert.equal((await call('reminders','claim')).length,1)
  assert.equal((await call('reminders','claim')).length,0)
  await call('planner','edit',{id:daily.id,title:daily.title,reminderTime:'17:40'})
  assert.equal((await call('reminders','inbox')).unread,0)
  await db.exec("set reminder_test.clock='2026-12-27T12:10:00Z'")
  assert.equal((await call('reminders','inbox')).unread,1)
  await call('reminders','seen')
  assert.equal((await call('reminders','inbox')).unread,0)
  assert.deepEqual(await call('reminders','claim'),[])
  await db.exec("set reminder_test.clock='2026-12-27T12:30:00Z'")
  inbox=await call('reminders','inbox')
  assert.equal(inbox.unread,1)
  assert.equal(inbox.alerts[0].id,weekly.id)
  assert.equal(inbox.alerts[0].progress,1)
  assert.equal(inbox.alerts.some(alert=>alert.id===done.id),false)
  await call('planner','tick',{id:weekly.id,checked:true})
  assert.equal((await call('reminders','inbox')).unread,0)
  await db.exec(`set reminder_test.uid='${other}'`)
  assert.deepEqual((await call('reminders','inbox')).alerts,[])
  await assert.rejects(db.query('select * from planner_alerts'))
  await db.exec('reset role; create role service_role')
  await db.exec(readFileSync('push.sql','utf8').replaceAll('statement_timestamp()',"(current_setting('reminder_test.clock')::timestamptz)"))
  await db.exec(`set role authenticated; set reminder_test.uid='${owner}'`)
  const pushTask=await call('planner','create',{title:'Background reminder',startsOn:date,reminderTime:'18:00'})
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}}
  await assert.rejects(db.query("select push_action('subscribe',$1)",[{...subscription,endpoint:'https://example.test/push'}]),/unsupported/)
  await db.query("select push_action('subscribe',$1)",[subscription])
  await assert.rejects(db.query('select * from claim_planner_push()'))
  await db.exec('set role service_role')
  const deliveries=(await db.query('select * from claim_planner_push()')).rows
  assert.equal(deliveries.length,1)
  assert.equal(deliveries[0].item_id,pushTask.id)
  assert.deepEqual((await db.query('select * from claim_planner_push()')).rows,[])
  await db.query("select finish_planner_push($1,$2,'sent')",[pushTask.id,deliveries[0].subscription_id])
  await db.exec("set reminder_test.clock='2026-12-27T12:40:00Z'")
  assert.deepEqual((await db.query('select * from claim_planner_push()')).rows,[])
  console.log('Daily and weekly reminder timing, rescheduling, claiming, completion and isolation passed.')
}finally{await db.close()}
