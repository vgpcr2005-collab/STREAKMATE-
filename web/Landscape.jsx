import React from 'react'
export default function Landscape(){
 return <svg aria-hidden="true" viewBox="0 0 720 660" preserveAspectRatio="none" className="absolute bottom-0 w-full h-[65%]">
 <defs>
 <radialGradient id="halo"><stop stopColor="#fff9ca"/><stop offset="1" stopColor="#ff9776" stopOpacity="0"/></radialGradient>
 <linearGradient id="ridge" x2="0" y2="1"><stop stopColor="#623d99"/><stop offset="1" stopColor="#201946"/></linearGradient>
 <linearGradient id="path" x2="0" y2="1"><stop stopColor="#ffdc99"/><stop offset="1" stopColor="#e291ef"/></linearGradient>
 <path id="pine" d="M0 0L-6 22 -3 21 -10 35 -5 33 -13 50 -7 47 -16 64 -2 61 -2 70 2 70 2 61 16 64 7 47 13 50 5 33 10 35 3 21 6 22Z"/>
 </defs>
 <circle cx="483" cy="240" r="225" fill="url(#halo)"/>
 <circle cx="483" cy="240" r="93" fill="#fff4ce"/>
 <g fill="#ffddcb" opacity=".56"><path d="M0 126L230 152 0 148M720 96L480 132 720 114M720 151L583 169 720 166M50 206L374 217 242 220Z"/></g>
 <path fill="#db819e" d="M0 185L70 235 103 222 186 267 226 254 290 281 355 231 369 234 404 207 469 255 507 238 563 255 670 182 720 213V660H0"/>
 <path fill="#a362ab" d="M0 282L95 221 127 229 163 208 267 303 315 284 423 312 550 276 583 281 720 202V660H0"/>
 <path fill="#7950a6" d="M0 238L157 324 201 316 363 385 720 253V660H0"/>
 <path fill="url(#ridge)" d="M0 339L96 363 250 396 339 327 381 314 453 261 475 260 539 317 720 399V660H0"/>
 <path fill="#f69b9b" d="M460 260L382 326 392 324 312 405 339 340 280 379 341 326 379 314 451 261Z"/>
 <path fill="#32205f" d="M0 310Q191 387 332 439T720 360V660H0"/>
 <path fill="#201944" d="M0 495Q267 435 415 418T720 307V660H0"/>
 <path fill="url(#path)" d="M466 262C405 326 535 312 449 368S638 427 358 492 474 553 538 660H267C178 556 106 544 332 482S394 437 416 393 467 359 456 318Q437 282 466 262"/>
 {[0,1].map(j=><g key={j} fill={j?'#12112c':'#241847'}>{Array.from({length:82},(_,i)=>{
 const x=i*9,d=Math.abs(x-360)/360,h=(.2+Math.sin(i*43+j)**2)*d*(j?2.9:1.9)
 if(d<.42)return null;return <use key={i} href="#pine" transform={`translate(${x} ${(j?690:520)-d*190-h*62}) scale(${h})`}/>
 })}<path d={j?'M0 459Q120 518 250 660H0M720 468L520 660H720':'M0 327L270 520 0 660M720 325L545 491 720 660'}/></g>)}
 <g fill="none" stroke="#522d66" strokeWidth="3">{[[230,153],[278,180],[289,123]].map(([x,y])=><path key={x} d={`M${x} ${y}q12 -2 20 8q4 -13 17 -15`}/>)}</g>
 </svg>
}
