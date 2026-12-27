import React from 'react'
import {Flame} from 'lucide-react'
import Landscape from './Landscape'
import './hero.css'

export default function Hero(){
 return <div className="scene" aria-hidden="true">
 <Landscape/>
 <div className="medal">
 <div className="coin">
 {Array.from({length:13},(_,i)=><i key={i} style={{transform:'translateZ('+(i-6)+'px)'}}/>)}
 <div className="face"><Flame fill="#ff782e" stroke="#fff7c6" strokeWidth={1.6}/></div>
 </div>
 <b/><b/><b/>
 </div>
 </div>
}

export function parallax(event){
 if(event.pointerType!=='mouse')return
 const root=event.currentTarget
 root.style.setProperty('--mx',event.clientX/window.innerWidth-.5)
 root.style.setProperty('--my',event.clientY/window.innerHeight-.5)
}
