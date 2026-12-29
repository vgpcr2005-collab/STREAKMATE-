import IslandScene from './IslandScene'
import {api} from './api'
import React,{useEffect,useState} from 'react'
const defaults={weather:'Stars',single:false,hidden:[]}
export function useLayoutPrefs(id){
 const key='sky-prefs-'+id
 function read(){try{return {...defaults,...JSON.parse(localStorage.getItem(key))}}catch{return defaults}}
 const [prefs,set]=useState(read)
 useEffect(()=>{
  const sync=()=>set(read())
  sync()
  window.addEventListener('sky-settings',sync)
  return ()=>window.removeEventListener('sky-settings',sync)
 },[id])
 function save(fields){
  const next={...prefs,...fields}
  localStorage.setItem(key,JSON.stringify(next));set(next)
  window.dispatchEvent(new Event('sky-settings'))
 }
 return [prefs,save]
}
export function SkySettings({prefs,save}){
 return <details className="sky-settings"><summary>Customize Today</summary>
  <div className="sm-actions">{['Habits','To-do','Challenges','Reminders'].map((label,i)=>
   <label key={label}><input type="checkbox" checked={!prefs.hidden.includes(i)} onChange={e=>save({hidden:e.target.checked?prefs.hidden.filter(k=>k!==i):[...prefs.hidden,i]})}/> {label}</label>)}
   <label><input type="checkbox" checked={prefs.single} onChange={e=>save({single:e.target.checked})}/> Single column</label>
  </div>
  <label><input type="checkbox" checked={!!prefs.island} onChange={e=>save({island:e.target.checked})}/> Interactive island background</label>
  <div className="sm-actions">Weather {['Stars','Rain','Snow','Off'].map(w=><button key={w} aria-pressed={w===prefs.weather} onClick={()=>save({weather:w})}>{w}</button>)}</div>
 </details>
}
export function SkyBackdrop({id,children}){
 const [{island}]=useLayoutPrefs(id)
 const [world,set]=useState(null)
 useEffect(()=>{
  let active=true
  set(null)
  if(!island)return
  const refresh=()=>api('world',{operation:'world'}).then(data=>{if(active)set(data)}).catch(()=>{})
  refresh()
  window.addEventListener('studio-refresh',refresh)
  return ()=>{active=false;window.removeEventListener('studio-refresh',refresh)}
 },[island,id])
 return world?<div className="sky-backdrop"><IslandScene world={world}/></div>:children
}
export function SkyWeather({id}){
 const [{weather}]=useLayoutPrefs(id)
 return weather==='Off'?null:<div aria-hidden="true" className={'sky-weather '+weather}>
  {Array.from({length:40},(_,i)=><i key={i} style={{left:(i*33.7%100)+'%',top:(i*43.4%100)+'%',animationDelay:-i*.79+'s','--depth':1+i%4}}/>)}
 </div>
}
