// Keep a short lead-in so the first syllable survives speech detection.
// Samples stay in this worklet until a complete phrase is ready for playback.
class TeddyVoice extends AudioWorkletProcessor {
 constructor(){
  super()
  this.leading=new Float32Array(Math.round(sampleRate*.22))
  this.samples=new Float32Array(Math.round(sampleRate*12))
  this.floor=.002
  this.reset()
  this.port.onmessage=()=>this.reset()
 }
 reset(){
  this.paused=false
  this.cursor=this.length=this.run=this.quiet=0
  this.leading.fill(0)
 }
 process(inputs){
  const block=inputs[0][0]
  if(!block||this.paused)return true
  let power=0
  for(const v of block)power+=v*v
  const level=Math.sqrt(power/block.length)
  if(!this.length){
   for(const v of block){
    this.leading[this.cursor]=v
    this.cursor=(this.cursor+1)%this.leading.length
   }
   if(level>Math.max(.009,this.floor*3))this.run+=block.length
   else{
    this.run=Math.max(0,this.run-2*block.length)
    this.floor+=.015*(Math.min(level,.015)-this.floor)
   }
   if(this.run<sampleRate*.042)return true
   this.samples.set(this.leading.subarray(this.cursor))
   this.samples.set(this.leading.subarray(0,this.cursor),this.leading.length-this.cursor)
   this.length=this.leading.length
   return true
  }
  const n=Math.min(block.length,this.samples.length-this.length)
  this.samples.set(block.subarray(0,n),this.length)
  this.length+=n
  this.quiet=level>Math.max(.005,this.floor*1.8)?0:this.quiet+n
  if(this.quiet>=sampleRate*.67||this.length===this.samples.length){
   const end=this.length-Math.max(0,this.quiet-Math.round(sampleRate*.09))
   const phrase=this.samples.slice(0,end)
   this.paused=true
   this.samples.fill(0)
   this.leading.fill(0)
   this.port.postMessage(phrase,[phrase.buffer])
  }
  return true
 }
}
registerProcessor('teddy-voice',TeddyVoice)
