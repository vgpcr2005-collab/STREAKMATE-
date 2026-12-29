// Draw smooth plush parts directly against the island's perspective depth buffer.
// Transform view rays into unit spheres for accurate normals at every angle.
const {sin,cos,sqrt,min,max,PI}=Math
export function teddy(buffer,project,scale,angle,pitch,w,t,solo,motion={}){
 const {image:{width,height},pixels,depth}=buffer
 const ca=cos(angle),sa=sin(angle),sp=sin(pitch),cp=cos(pitch)
 const {action='',age=0,look=0,mouth=0}=motion
 const sleeping=action==='sleep',happy=['tickle','wave','feed','dance'].includes(action)
 const dancing=action==='dance',chewing=action==='feed'
 const beat=sin(age*10),lift=dancing?.27*Math.abs(beat):action==='tickle'?.12*Math.abs(beat):0
 const size=solo?1.28:(.66+min(14,w.days)*.016)
 const X=solo?0:.65,Y=.06+lift*size,Z=solo?0:1.45
 const fur=w.days>=14?0xffb541:0xe49a60,honey=w.days>=14?0xffc958:0xf3ae75
 const cream=0xffe4b5,rose=0xf1847d,ink=0x402033
 const sway=dancing?.21*beat:action==='tickle'?.09*beat:.028*sin(t*1.9)
 const breath=.027*sin(t*2.4)
 const tilt=sleeping?-.18:action==='listen'?.2:sway+.055*sin(t*1.7)
 const headY=2.07+breath+(sleeping?-.15:chewing?.065*beat:0)
 const gaze=look*.14+(action==='listen'?.1:0)
 function part(x,y,z,a,b,c,col,style='fur',roll=0,yaw=0){
  const [cx,cy,s]=project([X+x*size,Y+y*size,Z+z*size])
  const zoom=s*size,phi=angle-yaw,co=cos(phi),si=sin(phi)
  const cr=cos(roll),sr=sin(roll)
  // Inverse object rotation, with per-axis radius scaling.
  const ux=co*cr/a,uy=-sp*(si*cr)/a+cp*sr/a,uz=(cp*si*cr+sp*sr)/a
  const vx=-co*sr/b,vy=(sp*si*sr+cp*cr)/b,vz=(-cp*si*sr+sp*cr)/b
  const wx=-si/c,wy=-sp*co/c,wz=cp*co/c
  const A=uz*uz+vz*vz+wz*wz
  const rx=zoom*sqrt((ux*a*a)**2+(vx*b*b)**2+(wx*c*c)**2)+2
  const ry=zoom*sqrt((uy*a*a)**2+(vy*b*b)**2+(wy*c*c)**2)+2
  const x0=max(0,Math.floor(cx-rx)),x1=min(width-1,Math.ceil(cx+rx))
  const y0=max(0,Math.floor(cy-ry)),y1=min(height-1,Math.ceil(cy+ry))
  const plush=style==='fur'&&solo,gloss=style==='glass',r=col>>16,g=(col>>8)&255,blue=col&255
  for(let j=y0;j<=y1;j++){
   const dy=(cy-j)/zoom
   for(let i=x0;i<=x1;i++){
    const dx=(i-cx)/zoom
    const u=ux*dx+uy*dy,v=vx*dx+vy*dy,q=wx*dx+wy*dy
    const B=u*uz+v*vz+q*wz
    const index=j*width+i
    let noise=0
    if(plush){
     let seed=Math.imul(i+8191*j,0x45d9f3b)
     seed=Math.imul(seed^(seed>>>16),0x45d9f3b)
     noise=((seed^(seed>>>16))&255)/255-.5
    }
    const disc=B*B-A*(u*u+v*v+q*q-1-(plush?noise*.022:0))
    if(disc<0)continue
    const root=sqrt(disc),dz=(root-B)/A
    const distance=s/(1-dz*zoom/(scale*24))
    if(distance<depth[index])continue
    depth[index]=distance
    const U=u+uz*dz,V=v+vz*dz,Q=q+wz*dz
    let nx=U*ux+V*vx+Q*wx,ny=U*uy+V*vy+Q*wy
    const inv=1/sqrt(nx*nx+ny*ny+root*root)
    nx*=inv;ny*=inv
    const nz=root*inv
    const key=max(0,-.45*nx+.73*ny+.53*nz)
    const rim=(1-nz)**2
    const light=.73+.41*key+.08*ny+noise*.135
    const shine=gloss?105*max(0,-.32*nx+.54*ny+.78*nz)**14:0
    const edge=(gloss?42:57)*rim+shine
    pixels[index]=0xff000000|(min(255,blue*light+edge+9)<<16)|(min(255,g*light+edge*.81)<<8)|min(255,r*light+edge)
   }
  }
 }
 function head(x,y,z,a,b,c,col,style,roll=0){
  const u=x*cos(gaze)+z*sin(gaze)
  part(u*cos(tilt)-y*sin(tilt)+sway*.64,headY+y*cos(tilt)+u*sin(tilt),z*cos(gaze)-x*sin(gaze),a,b,c,col,style,roll+tilt,gaze)
 }
 part(0,.78,-.56,.28,.27,.25,cream)
 part(0,.85,0,.69,.79+breath,.56,fur)
 part(0,.79,.39,.49,.56,.22,cream)
 for(const sign of [-1,1]){
  if(w.days>=3){
   for(let i=0;i<3;i++)part(sign*(.98-i*.11),1.21-i*.17+.09*sin(t*4),-.32,.47,.16,.11,0xb494fa,'fur',sign*(.67-i*.29))
  }
  const wave=sign===1&&action==='wave'
  const move=wave?1.92+beat*.35:sleeping?-.44:dancing?1.1+sign*.72*beat:.24+.06*sin(t*2)
  const armX=sign*(.55+.30*sin(move)),armY=1.15-.30*cos(move)
  part(armX,armY,.14,.24,.46,.245,honey,'fur',sign*move)
  if(wave)part(armX+sign*.19*sin(move),armY-.19*cos(move),.345,.14,.14,.052,rose)
  const foot=sign*.46,fy=.315+(dancing?max(0,sign*beat)*.16:0)
  part(foot,fy,.32,.36,.32,.39,honey)
  part(foot,fy,.635,.242,.225,.095,cream)
  part(foot,fy-.054,.725,.119,.086,.024,rose)
  for(let i=-1;i<=1;i++)part(foot+.105*i,fy+.102-.03*i*i,.708,.042,.052,.023,rose)
 }
 // Short satin bow, or the purchased scarf.
 if(w.scarf){
  part(0,1.34,.01,.755,.185,.66,0xd72c52)
  part(.36,1,.58,.155,.38,.095,0xf84657,'fur',.35)
 }else{
  for(const s of [-1,1])part(s*.18,1.31,.59,.21,.154,.114,0x8755da,'silk',s*.25)
  part(0,1.31,.69,.105,.105,.075,0xffbb43,'glass')
 }
 head(0,0,0,1.035,.887,.82,honey)
 for(const s of [-1,1]){
  head(.759*s,.649,-.13,.373,.372,.239,fur)
  head(.759*s,.649,.028,.258,.25,.103,0x9a4c42)
  head(.759*s,.625,.078,.208,.199,.074,0xf49183)
  head(.609*s,-.156,.635,.162,.087,.065,0xff9381)
  const ex=s*.401
  const blink=sleeping||action==='tickle'?0:max(0,min(1,(.999-cos(t*1.61+2))*60))
  if(blink<.18){
   for(let i=-4;i<=4;i++)head(ex+i*.032,.06+(sleeping?-1:1)*(.052-.003*i*i),.782-i*s*.014,.028,.023,.027,ink,'matte')
  }else{
   head(ex,.072,.747,.158,.193*blink,.122,0x51252b,'glass')
   head(ex,.083,.798,.134,.155*blink,.104,0x1f1223,'glass')
   head(ex-.043,.152,.894,.047,.047*blink,.022,0xffffff,'glass')
   head(ex+.053,.04,.899,.019,.019*blink,.013,0xffefdb,'glass')
  }
  head(.417*s,.326+(action==='listen'?.065:0),.697,.105,.028,.029,0x87452f,'matte',s*-.18)
 }
 head(0,-.213,.739,.399,.303,.179,cream)
 head(0,-.131,.914,.142,.093,.072,0x512231,'glass')
 head(-.037,-.1,.978,.043,.014,.01,0xffc6ae,'glass')
 const open=chewing?.5+.46*beat:mouth||(!sleeping&&happy?.68:0)
 if(open>.06){
  head(0,-.318,.91,.132,.035+open*.094,.03,ink,'matte')
  head(0,-.331-open*.042,.938,.083,.04*open,.012,0xff7791,'matte')
 }else{
  for(let i=-6;i<=6;i++)head(i*.025,-.312+.0017*i*i,.91-.0006*i*i,.022,.016,.016,ink,'matte')
 }
 for(let i=-1;i<=1;i++)head(i*.12,.848,.15,.099,.139-i*i*.045,.102,fur,'fur',-.44)
 if(w.crown){
  head(0,.885,.04,.419,.158,.328,0xffb421,'glass')
  for(let i=-1;i<=1;i++)head(i*.288,1.029,.09,.106,.202-.044*i*i,.107,0xffca29,'glass',-.32*i)
  head(0,.903,.345,.084,.101,.055,0xd03f66,'glass')
 }
 if(chewing){
  const h=sin(min(PI,age*2))
  part(0,.8+h*.8,1.18,.18,.185,.18,0xff3158,'glass')
  part(.046,1+h*.8,1.18,.107,.059,.08,0x59bd65)
 }
}
