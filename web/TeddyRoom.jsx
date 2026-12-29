import React,{useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Mic,ChevronLeft,ShoppingBag,X,Square,Heart,AudioLines} from 'lucide-react'
import IslandScene from './IslandScene'
import './teddy.css'

const words={wave:'Hi, friend!',tickle:'Hee hee!',dance:'Watch my moves!',sleep:'Zzz…',feed:'Yum!',listen:'I’m listening…',talk:'My turn!'}
const stopStream=stream=>stream?.getTracks().forEach(track=>track.stop())

export default function TeddyRoom({world,balance,notice,children}){
 const shop=useRef(null)
 const animation=useRef({action:'',since:0,look:0,mouth:0})
 const job=useRef(null),timeout=useRef(),meals=useRef(world.meals)
 const [action,setAction]=useState(''),[voice,setVoice]=useState(''),[error,say]=useState('')
 function move(next){
  clearTimeout(timeout.current)
  Object.assign(animation.current,{action:next,since:performance.now(),dirty:true,mouth:0})
  setAction(next)
  if(['tickle','wave','dance','feed'].includes(next))
   timeout.current=setTimeout(()=>move(''),next==='dance'?4200:next==='feed'?1550:1900)
 }
 useEffect(()=>{
  if(action||voice)return
  const nap=setTimeout(()=>{if(!job.current&&!shop.current?.open)move('sleep')},55000)
  return ()=>clearTimeout(nap)
 },[action,voice])
 function play(next){
  if(job.current)return
  say('')
  move(action==='sleep'?'wave':next)
 }
 useEffect(()=>{
  if(world.meals>meals.current&&!job.current){shop.current?.close();move('feed')}
  meals.current=world.meals
 },[world.meals])
 function cleanup(){
  const current=job.current
  if(!current)return
  job.current=null
  clearTimeout(current.resume)
  if(current.listener){current.listener.port.close();current.listener.disconnect()}
  cancelAnimationFrame(current.frame)
  stopStream(current.stream)
  current.context?.close().catch(()=>{})
 }
 function finish(message=''){
  cleanup();setVoice('');move('');say(message)
 }
 useEffect(()=>{
  const hide=()=>{if(document.hidden&&job.current)finish()}
  document.addEventListener('visibilitychange',hide)
  return ()=>{clearTimeout(timeout.current);cleanup();document.removeEventListener('visibilitychange',hide)}
 },[])
 async function talk(){
  if(job.current){finish();return}
  if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode||!window.AudioContext){
   say('Voice repeat needs a browser with microphone support on localhost or HTTPS.');return
  }
  say('');move('');setVoice('request')
  const current={}
  job.current=current
  try{
   const ctx=current.context=new AudioContext()
   await Promise.all([ctx.resume(),ctx.audioWorklet.addModule('/teddy-voice.js')])
   if(job.current!==current)return
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
   if(job.current!==current){stopStream(stream);return}
   current.stream=stream
   const track=stream.getAudioTracks()[0]
   track.onended=()=>{if(job.current===current)finish('Microphone disconnected.')}
   const listener=current.listener=new AudioWorkletNode(ctx,'teddy-voice',{channelCount:1,channelCountMode:'explicit'})
   ctx.createMediaStreamSource(stream).connect(listener)
   // The worklet emits silence on its audio output. Only the pitched player is audible.
   listener.connect(ctx.destination)
   listener.onprocessorerror=()=>{if(job.current===current)finish('Could not listen. Try turning the mic on again.')}
   listener.port.onmessage=({data})=>{
    if(job.current!==current)return
    track.enabled=false
    try{
     const player=ctx.createBufferSource(),meter=ctx.createAnalyser()
     player.buffer=ctx.createBuffer(1,data.length,ctx.sampleRate)
     player.buffer.copyToChannel(data,0)
     player.playbackRate.value=1.36
     player.connect(meter);meter.connect(ctx.destination)
     meter.fftSize=512
     const waveform=new Float32Array(meter.fftSize)
     const sync=()=>{
      meter.getFloatTimeDomainData(waveform)
      let sum=0
      for(const x of waveform)sum+=x*x
      animation.current.mouth=Math.min(1,Math.sqrt(sum/waveform.length)*14)
      current.frame=requestAnimationFrame(sync)
     }
     player.onended=()=>{
      if(job.current!==current)return
      cancelAnimationFrame(current.frame)
      player.disconnect();meter.disconnect()
      animation.current.mouth=0
      // Let the speaker tail fade before rearming the same microphone.
      current.resume=setTimeout(()=>{
       if(job.current!==current)return
       track.enabled=true
       listener.port.postMessage('resume')
       move('listen');setVoice('record')
      },180)
     }
     setVoice('play');move('talk');player.start();sync()
    }catch{finish('Playback failed. Try turning the mic on again.')}
   }
   move('listen');setVoice('record')
  }catch(e){
   if(job.current===current)finish(e.name==='NotAllowedError'?'Microphone permission is off. Allow it for this site to use voice repeat.':'Could not start the microphone. Check your input device.')
  }
 }
 const micLabel=voice==='request'?'Cancel':voice?'Turn off microphone':'Talk to me'
 return <div className={'bear-room '+(action==='sleep'?'napping':'')}>
  <div className="nursery" aria-hidden="true">
   <div className="bear-window"><i/><b/></div>
   <div className="bear-floor"/><div className="bear-mat"/>
   <div className="bear-plant"><i/><i/><i/><b/></div>
   <div className="bear-shelf"><i/><i/><i/><b/></div>
  </div>
  <Link className="bear-icon bear-back" to="/world" aria-label="Back to island"><ChevronLeft/></Link>
  <button className="bear-icon bear-shop" aria-label="Teddy shop" disabled={!!voice} onClick={()=>shop.current.showModal()}><ShoppingBag/></button>
  <div className="bear-view">
   <IslandScene world={world} petOnly animation={animation} onTap={play}/>
   {action&&<span className="bear-bubble" key={action} role="status">{words[action]}</span>}
   {['wave','tickle','feed'].includes(action)&&<div className="bear-hearts" aria-hidden="true">{[1,2,3].map(i=><Heart key={i} fill="currentColor"/>)}</div>}
  </div>
  <button className={'bear-icon bear-mic '+voice} aria-pressed={!!voice} aria-label={micLabel} aria-describedby="mic-info" title={micLabel} onClick={talk}>
    {voice==='record'?<AudioLines/>:voice?<Square size={19}/>:<Mic/>}
  </button>
  <span className="sr-only" id="mic-info">Repeats each phrase on this device until you tap again or leave this screen. Audio is never uploaded.</span>
  {error&&<p className="bear-error" role="alert">{error}</p>}
  <dialog ref={shop} aria-label="Teddy shop" onClick={e=>{if(e.target===shop.current)shop.current.close()}}>
   <div className="sm-row"><strong>{balance} coins</strong><button aria-label="Close shop" onClick={()=>shop.current.close()}><X size={17}/></button></div>
   {notice&&<p role="status">{notice}</p>}
   {children}
  </dialog>
 </div>
}
