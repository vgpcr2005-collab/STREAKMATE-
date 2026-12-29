import {teddy} from './teddy'
import React,{useEffect,useRef,useState} from 'react'

// CPU projection keeps the island usable on browsers without hardware WebGL.
const tau=Math.PI*2, {sin,cos}=Math
// Reuse a depth buffer so intersecting surfaces stay solid while rotating.
const buffers=new WeakMap()
function paint(ctx,width,height,faces,drawPet){
 let saved=buffers.get(ctx.canvas)
 if(!saved||saved.image.width!==width||saved.image.height!==height){
  const image=ctx.createImageData(width,height)
  saved={image,pixels:new Uint32Array(image.data.buffer),depth:new Float32Array(width*height)}
  buffers.set(ctx.canvas,saved)
 }
 const {image,pixels,depth}=saved
 pixels.fill(0);depth.fill(-Infinity)
 function triangle(a,b,c,color){
  const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])))
  const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])))
  const bx=b[0]-a[0],by=b[1]-a[1],cx=c[0]-a[0],cy=c[1]-a[1],det=bx*cy-by*cx
  if(Math.abs(det)<.0001)return
  const du=cy/det,dv=-by/det
  for(let y=y0;y<=y1;y++){
   let u=((x0-a[0])*cy-(y-a[1])*cx)/det,v=((y-a[1])*bx-(x0-a[0])*by)/det
   for(let x=x0;x<=x1;x++,u+=du,v+=dv){
    if(u<-.00001||v<-.00001||u+v>1.00001)continue
    const i=y*width+x,d=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2])
    if(d>depth[i]){depth[i]=d;pixels[i]=color}
   }
  }
 }
 for(const [points,color] of faces)for(let i=1;i<points.length-1;i++)triangle(points[0],points[i],points[i+1],color)
 drawPet(saved)
 ctx.putImageData(image,0,0)
}
function shade(color,f){
 const n=parseInt(color,16)
 const channel=k=>Math.min(255,Math.round(((n>>k)&255)*f))
 return 0xff000000|(channel(0)<<16)|(channel(8)<<8)|channel(16)
}
function render(canvas,w,angle,t,night,petOnly,motion){
 const ctx=canvas.getContext('2d'),width=canvas.width,height=canvas.height
 ctx.clearRect(0,0,width,height)
 const faces=[],scale=Math.min(width/(petOnly?3.45:11.8),height/(petOnly?5.28:8.2))
 const pitch=petOnly ? .045 : .37,ca=cos(angle),sa=sin(angle),cp=cos(pitch),sp=sin(pitch)
 function project([x,y,z]){
  const depth=sa*x+ca*z
  const d=depth*cp+y*sp
  const s=scale*24/(24-d)
  return [width/2+(x*ca-z*sa)*s,height*(petOnly ? .885 : .51)-(y*cp-depth*sp)*s+(petOnly?0:scale*.07*sin(t)),s]
 }
 function face(points,color,brightness=1){
  const p=points.map(project)
  faces.push([p,shade(color,brightness*(night ? .86 : 1))])
 }
 function ring(x,y,z,r,h,top,color,n=9,rz=1){
  const point=(i,r,dy)=>[x+cos(i*tau/n)*r,y+dy,z+sin(i*tau/n)*r*rz]
  const lid=[]
  for(let i=0;i<n;i++){
   const a=point(i,top,h)
   face([point(i,r,0),point(i+1,r,0),point(i+1,top,h),a],color,.85-.19*cos((i+.5)*tau/n))
   lid.push(a)
  }
  if(top)face(lid,color,1.13)
 }
 if(!petOnly){
  // A faceted basalt base, moss ledges and a stepped waterfall.
  ring(0,-2.9,0,.48,1.65,3.42,'65468b',16)
  ring(0,-1.26,0,3.42,.96,4,'9174ae',16)
  ring(0,-.31,0,4,.34,3.97,'57b892',16)
  for(let i=0;i<16;i++){
   const a=i*tau/16,b=(i+1)*tau/16
   face([[0,.04,0],[3.98*cos(a),.04,3.98*sin(a)],[3.98*cos(b),.04,3.98*sin(b)]],i%3?'89d58a':'9ada91')
  }
  // Low garden border, stepping stones, and contact shadows.
  for(let i=0;i<38;i++){
   const a=i*tau/38,x=cos(a)*3.55,z=sin(a)*3.55
   if(z>2.5&&x<-.45&&x>-2.5)continue
   const radius=.14+(i*13%7)*.035
   ring(x,.05,z,radius,.12+radius*.5,radius*.56,['49a476','73c662','adce5a','7ac77a'][i%4],6)
   if(i%3===0)ring(x,.23,z,.045,.17,.085,i%2?'ff948b':'ffe3a0',6)
  }
  for(let i=0;i<8;i++){
   const x=.36*sin(i*.6)-.12
   ring(x,.07,2.85-i*.48,.32,.05,.29,'ffe09e',7,.6)
  }
  ring(.65,.065,1.45,.77,.014,.76,'66af74',12,.72)
  ring(-2.8,.066,-1,.71,.01,.71,'66af74',12,.78)
  for(let i=0;i<12;i++){
   const z=1.2+i*.23
   ring(-1.32+.27*sin(i*.4),.065,z,.49,.02,.49,'66dffc',8,.5)
  }
  for(let i=0;i<16;i++){
   const y=.09-i*.19,x=-1.43+.10*sin(t*2+i*.6),next=-1.43+.10*sin(t*2+(i+1)*.6)
   face([[x-.45,y,3.8],[x+.38,y,3.8],[next+.38,y-.19,3.8],[next-.45,y-.19,3.8]],i%4===Math.floor(t*5)%4?'cbffff':'59d3ff')
  }
  for(const [x,z,r] of [[-4.7,0,.4],[4.5,1,.48],[3,-4,.36]]){
   ring(x,-1+sin(t+x)*.14,z,.06,.8,r,'8165a8')
   ring(x,-.2+sin(t+x)*.14,z,r,.12,r,'8bda95')
  }
  for(const [i,[x,z]] of [[-2.8,-1],[-1.8,-2.6],[2.8,-1],[3,1],[-2.9,1],[1,-3],[-.6,-2.8],[2,2.3]].entries()){
   if(i>w.checks)break
   const k=.65+(i%3)*.16+Math.min(.3,w.best*.02)
   ring(x,.06,z,.14,.8*k,.12,'955249')
   for(let j=0;j<3;j++)ring(x,(.46+j*.42)*k,z,(.81-j*.14)*k,1.12*k,0,['258878','38ac87','6bce93'][j])
  }
  function house(x,z,k){
   ring(x,.06,z,.9*k,1.15*k,.9*k,'ffce92',6)
   ring(x,1.19*k,z,1.2*k,1.04*k,.02,'dd5674',6)
   ring(x+.5*k,1.6*k,z,.19*k,.65*k,.19*k,'945577',4)
   face([[x-.22*k,.08,z+.8*k],[x+.22*k,.08,z+.8*k],[x+.22*k,.85*k,z+.8*k],[x-.22*k,.85*k,z+.8*k]],night?'fff07b':'713d64')
  }
  if(w.checks>=3)house(-1,-1,1.1)
  if(w.checks>=10)house(1.5,-1.6,.86)
  if(w.best>=3){
   ring(0,.1,-2.5,.46,2.8,.35,'b0a3f4')
   ring(0,2.9,-2.5,.62,1,0,'ffbf45')
  }
  for(let i=0;i<Math.min(25,4+w.best*2);i++){
   const a=i*2.4
   ring(cos(a)*3.45,.09,sin(a)*3.45,.07,.2,.13,i%2?'ffd151':'ff86be',5)
  }
 }
 paint(ctx,width,height,faces,buffer=>teddy(buffer,project,scale,angle,pitch,w,t,petOnly,motion))
}
export default function IslandScene({world,petOnly=false,animation,onTap}){
 const ref=useRef(),angle=useRef(petOnly?0:-.28),drag=useRef(null),start=useRef(null)
 const [hour,setHour]=useState(new Date().getHours())
 const night=hour<6||hour>=18
 useEffect(()=>{
  const interval=setInterval(()=>setHour(new Date().getHours()),30000)
  const canvas=ref.current
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
  let frame,last=-100,prev
  function loop(now){
   frame=requestAnimationFrame(loop)
   if(document.hidden||now-last<50)return
   const r=canvas.getBoundingClientRect()
   if(!r.width||r.bottom<0||r.top>innerHeight)return
   const ratio=petOnly?Math.min(1.6,950/r.height):Math.min(2,Math.max(1.45,devicePixelRatio))
   const width=Math.round(r.width*ratio),height=Math.round(r.height*ratio)
   if(width!==canvas.width||height!==canvas.height){canvas.width=width;canvas.height=height;prev=null}
   const m=animation?.current
   if(reduce&&prev===angle.current&&!m?.action&&!m?.dirty)return
   if(m)m.dirty=false
   last=now;prev=angle.current
   render(canvas,world,angle.current+(reduce?0:.055*sin(now/1900)),reduce?0:now/1000,night,petOnly,
    m?{...m,age:(now-m.since)/1000}:undefined)
  }
  frame=requestAnimationFrame(loop)
  return ()=>{clearInterval(interval);cancelAnimationFrame(frame)}
 },[world,night,petOnly,animation])
 return <div className={(petOnly?'sky-scene bear-stage ':'sky-scene ')+(night?'night':'day')}>
  {!petOnly&&<><span className="sky-sun"/><span className="sky-cloud"/><span className="sky-cloud far"/></>}
  <canvas ref={ref} tabIndex={0} aria-label={petOnly?'Tap head to wave, belly to tickle, swipe to dance or hold to sleep. Enter, T, D or S.':'Rotate 3D view by dragging or using arrow keys'}
   onKeyDown={e=>{if(petOnly){const act={Enter:'wave',t:'tickle',d:'dance',s:'sleep'}[e.key];if(act)onTap(act);return}if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();angle.current+=e.key==='ArrowLeft'?-.25:.25}}}
   onPointerDown={e=>{start.current={x:e.clientX,y:e.clientY,time:performance.now()};drag.current=e.clientX;e.currentTarget.setPointerCapture(e.pointerId)}}
   onPointerUp={e=>{
    if(onTap&&start.current){
     const r=e.currentTarget.getBoundingClientRect()
     const swipe=Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>32
     onTap(swipe?'dance':performance.now()-start.current.time>600?'sleep':(e.clientY-r.top)/r.height<.53?'wave':'tickle')
    }
    start.current=null
   }}
   onPointerLeave={()=>{if(animation)animation.current.look=0}}
   onPointerMove={e=>{
    if(animation){const r=e.currentTarget.getBoundingClientRect();animation.current.look=(e.clientX-r.left)/r.width*2-1}
    if(!petOnly&&drag.current!==null){angle.current+=(e.clientX-drag.current)*.012;drag.current=e.clientX}}}
   onLostPointerCapture={()=>drag.current=null}/>
  {!petOnly&&<><small>{night?'Moonlight':'Daylight'} · Drag to rotate</small>
  <button onClick={()=>angle.current=-.28}>Recenter</button></>}
 </div>
}
