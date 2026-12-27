import React from 'react'
import {Flame,Check,Heart,Star,LockKeyhole,UserRound,Mail} from 'lucide-react'

export default function Emblem({page}){
 const front={forgot:Mail,reset:LockKeyhole,signup:UserRound}[page]||Flame
 return <div aria-hidden="true" className="emblem">
 <div className="cube">{[front,Check,Heart,Star,Check,Star].map((Icon,i)=>
 <div key={i} style={{transform:(i<4?'rotateY('+i*90:'rotateX('+(i===4?90:-90))+'deg) translateZ(23px)'}}>
 <Icon size={27} strokeWidth={2.6} fill={Icon===Flame?'#ffad63':'none'}/>
 </div>)}</div>
 </div>
}
