(()=>{
const screen=$('#space'),sky=$('.sky'),clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
let shortcut=false,lastIdle=0;
let target=0,pos=0,start=0,from=0,duration=0,lock=0,clock=0,last=0;
const small=()=>innerWidth<=920;
const gl=window.THREE&&screen.getContext('webgl2',{alpha:true,antialias:true});
let draw,resize;
let seed=772;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const dust=Array.from({length:3200},()=>[random()*3-1.5,random()*2-1,random()*2.65-.2,random()]);
function orbit(blue){
 const phase=(blue?.19:2.31)+.026*clock;
 const u=Math.cos(phase),v=Math.sin(phase);
 return blue?[1.54*u,.27+.38*v,1.53*v]:[1.94*u,.08+.87*v,1.83*v]
}
function framing(){
 const m=small(),aspect=innerWidth/innerHeight;
 const gold=m?[.819,.154,Math.min(.057,.085*aspect)]:[.849,.17,Math.min(.095,.057*aspect)];
 const blue=m?[.135,.914,Math.min(.076,.117*aspect)]:[.117,.833,Math.min(.146,.094*aspect)];
 return {gold,blue}
}
// Gold rises out of the bright arm. Blue passes close to the camera before banking left.
function bluePass(u,origin){
 const {blue}=framing(),lead=smooth(u/.65),bank=smooth((u-.53)/.47);
 const cx=origin[0]+(.59-origin[0])*lead-.09*bank;
 const cy=origin[1]+(.37-origin[1])*lead+.13*bank;
 const x=cx+(blue[0]-cx)*bank;
 const y=cy+(blue[1]-cy)*bank-.105*Math.sin(Math.PI*bank);
 const r=blue[2]*(1+1.42*Math.sin(Math.PI*bank)**2)/(1+6*(1-u)**2+37*(1-u)**4);
 return {second:[x,y,r],cx,cy}
}
function route(p){
 const k=Math.floor(Math.min(1,p)),u=p-k,e=smooth(u);
 const {gold,blue}=framing(),[a,h,r]=gold;
 const travel=k+e,speed=Math.sin(Math.PI*u)**2;
 if(k)return {...bluePass(u,[.29,.34]),first:[a+u*1.6,h-u*.25,r*(1+u*3.2)],travel,speed};
 const side=smooth((u-.57)/.43),lead=smooth(u/.63);
 const x=.72-.26*lead,y=.51+.08*lead;
 const first=[x+(a-x)*side,y+(h-y)*side-.105*Math.sin(Math.PI*side),
 r*(1+1.15*Math.sin(Math.PI*side)**2)/(1+9*(1-u)**2+34*(1-u)**5)];
 const shift=smooth((u-.65)/.35);
 return {first,second:[.29,.34,blue[2]/44*smooth((u-.8)/.2)],cx:x-.17*shift,cy:y-.25*shift,travel,speed}
}
if(gl){
 const renderer=new THREE.WebGLRenderer({canvas:screen,context:gl,alpha:true,antialias:true});
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.01,1000);
 const noise=new Uint8Array(256*256);for(let i=0;i<noise.length;i++)noise[i]=random()*255;
 const map=new THREE.DataTexture(noise,256,256,THREE.RedFormat);
 map.wrapS=map.wrapT=THREE.RepeatWrapping;map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
 function world(blue){
 const group=new THREE.Group();scene.add(group);
 const uniforms={tex:{value:map},t:{value:0},blue:{value:blue?1:0}};
 const vs=`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
 const sphere=new THREE.Mesh(new THREE.SphereGeometry(1,112,80),new THREE.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:`
 varying vec3 v;uniform sampler2D tex;uniform float t,blue;
 float n(vec2 p){return texture2D(tex,p/256.).r-.5;}
 float fb(vec2 p){return n(p)*.56+n(p*2.13)*.25+n(p*4.3)*.12+n(p*8.7)*.07;}
 void main(){
 vec3 N=normalize(v);
 vec3 col;
 if(blue>.5){
  vec2 q=vec2(atan(N.x,N.z)+t*.018,N.y);
  float f=fb(q*vec2(5.,15.));
  float sea=fb(q*4.+f)+.28*fb(q*23.);
  vec3 ocean=mix(vec3(.018,.12,.31),vec3(.17,.68,.85),smoothstep(-.24,.23,sea));
  col=mix(ocean,vec3(.84,.96,1.),smoothstep(.08,.34,sea+.18*f));
 }else{
  // Rotate the surface coordinates around the local polar axis. Lighting stays in place.
  float theta=t*.17;
  vec2 meridian=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*N.xz;
  float lon=atan(meridian.x,meridian.y);
  vec2 cloud=meridian*vec2(4.,3.)+vec2(1.8,14.)*N.y;
  float f=fb(cloud);
  float y=N.y+.095*f+.018*sin(9.*lon+f*5.)*length(meridian);
  // Unevenly spaced oval storms embedded in the rotating bands.
  float phase=4.*lon+.8*sin(lon)+.44;
  float latitude=.24+.19*sin(lon+.34)+.055*cos(3.*lon);
  vec2 delta=vec2(2.*sin(phase*.5), (N.y-latitude)*9.);
  float r=length(delta)+.12*f;
  float storm=1.-smoothstep(.48,1.42,r);
  y+=storm*(N.y-latitude)*.72;
  float band=.52+.25*sin(y*23.+f)+.14*sin(y*53.)+.09*sin(y*128.)+.055*sin(y*234.)+.32*fb(cloud*2.5);
  col=mix(vec3(.44,.19,.09),vec3(1.05,.89,.65),band);
  vec3 swirl=mix(vec3(.53,.18,.065),vec3(1.,.82,.54),smoothstep(.16,.95,r)+.14*sin(17.*r+5.*f));
  col=mix(col,swirl,storm*.91);
 }
 vec3 L=normalize(vec3(mix(-.82,.86,blue),.73,.16));
 float light=max(dot(N,L),0.);
 float rim=pow(1.-max(0.,N.z),3.);
 vec3 air=mix(vec3(1.,.66,.34),vec3(.25,.73,1.),blue);
 vec3 c=col*(.046+.99*pow(light,.72))+vec3(.012,.018,.046)+air*rim*(.11+light*1.45);
 if(blue<.5){float shadow=smoothstep(.005,.025,abs(N.y+.42*N.z-.09));c*=.6+.4*shadow;}
 gl_FragColor=vec4(c,1.);}`}));
 group.add(sphere);
 const moon=new THREE.Mesh(new THREE.SphereGeometry(.134,40,24),new THREE.ShaderMaterial({
   uniforms,vertexShader:vs,fragmentShader:`
   varying vec3 v;uniform sampler2D tex;uniform float blue;
   void main(){vec3 normal=normalize(v);float l=max(0.,dot(normal,normalize(vec3(mix(-.75,.75,blue),.8,.26))));
   float rock=.68+.26*texture2D(tex,normal.xy*.11).r;
   gl_FragColor=vec4(vec3(.042,.071,.126)+mix(vec3(1.,.83,.62),vec3(.76,.88,1.),blue)*rock*pow(l,.7),1.);}`}));
 group.add(moon);
 if(!blue){
 const ring=new THREE.Mesh(new THREE.RingGeometry(1.23,2.05,240),new THREE.ShaderMaterial({uniforms,side:THREE.DoubleSide,transparent:true,depthWrite:false,vertexShader:vs,fragmentShader:`
 varying vec3 v;void main(){float r=length(v.xy);
 float grain=.59+.10*sin(84.*r)+.08*sin(263.*r)+.1*sin(417.*r);
 float d=smoothstep(1.23,1.47,r)*(1.-smoothstep(1.93,2.05,r));
 if(r>1.72&&r<1.78)d*=.13;if(r>1.89)d*=.47;
 float lit=1.-.87*smoothstep(.0,.48,v.x)*(1.-smoothstep(.68,.93,abs(v.y)));
 gl_FragColor=vec4(vec3(1.,.83,.61)*lit,grain*d);}`}));
 ring.rotation.x=-1.05;group.add(ring)
 }
 const halo=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexShader:vs,fragmentShader:`
 varying vec3 v;uniform float blue;void main(){float r=length(v.xy);float d=max(0.,r-1.);
 vec3 a=mix(vec3(1.,.54,.18),vec3(.2,.66,1.),blue);
 float s=clamp(.42+dot(v.xy,vec2(blue-.5,.38)),.1,1.);
 gl_FragColor=vec4(a,s*(.36*exp(-d*30.)+.13*exp(-d*3.8)));}`}));
 halo.position.z=-.02;group.add(halo);
 return {group,uniforms,moon}
 }
 const planets=[world(false),world(true)];
 // Both ends of every streak share the same seed. Project them on the GPU.
 const geo=new THREE.BufferGeometry(),seeds=new Float32Array(dust.length*8);
 dust.forEach((row,i)=>{seeds.set(row,i*8);seeds.set(row,i*8+4)});
 geo.setAttribute('position',new THREE.BufferAttribute(seeds,4));
 const flight={center:{value:new THREE.Vector2()},travel:{value:0},speed:{value:0},fade:{value:0}};
 const lines=new THREE.LineSegments(geo,new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,uniforms:flight,
 transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
 vertexShader:`precision highp float;
 in vec4 position;uniform vec2 center;uniform float travel,speed,fade;out float brightness;
 void main(){
  float d=mod(position.z-travel*1.08+2.65,2.65)+.06;
  float endPoint=float(gl_VertexID%2);
  float depth=d*(1.+endPoint*(.0015+.036*speed/(d+.24)));
  vec2 xy=position.xy/depth+center;
  float alpha=(.14+.84*position.w)*smoothstep(0.,.5,2.68-d)*smoothstep(0.,.2,d-.06)*fade;
  brightness=alpha*mix(1.,.24,endPoint);
  gl_Position=vec4(xy*2.-1.,1.00002-.02/(depth*14.),1.);
 }`,
 fragmentShader:`precision highp float;in float brightness;out vec4 outputColor;void main(){outputColor=vec4(.78,.86,1.,brightness*.82);}`}));
 lines.frustumCulled=false;scene.add(lines);
 resize=()=>{renderer.setPixelRatio(Math.min(1.6,devicePixelRatio,Math.sqrt(1850000/(innerWidth*innerHeight))));renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()};
 draw=(p,path)=>{
 const {first,second,cx,cy,speed,travel}=path;
 const H=2*Math.tan(26*Math.PI/180),W=H*camera.aspect;
 camera.position.z=-travel*1.08;
 planets.forEach(({group,uniforms,moon},i)=>{
 const [x,y,r]=i?second:first;
 group.visible=r>.0001&&x<1.65;
 uniforms.t.value=clock;
 const depth=1/Math.max(.0001,r*H);
 group.position.set((x-.5)*W*depth,(.5-y)*H*depth,camera.position.z-depth);
 group.quaternion.identity();group.rotateZ(i?.14:.28);
 moon.position.set(...orbit(i));
 });
 flight.center.value.set(cx-.5,.5-cy);
 flight.speed.value=speed;flight.travel.value=travel;flight.fade.value=smooth(p*3);
 renderer.render(scene,camera)
 };
}else{
 const ctx=screen.getContext('2d');
 resize=()=>{screen.width=innerWidth;screen.height=innerHeight};
 draw=(p,path)=>{
 const w=screen.width,h=screen.height;ctx.clearRect(0,0,w,h);
 ctx.fillStyle='#ccddee';ctx.globalAlpha=smooth(p*3);
 for(const [x,y,z,q] of dust){let d=(z+2.65-path.travel*1.08)%2.65+.06;ctx.fillRect((path.cx+x/d)*w,(path.cy+y/d)*h,q*2,q*2)}
 ctx.globalAlpha=1;
 [path.first,path.second].forEach(([x,y,r],i)=>{
 if(!r)return;
 ctx.save();ctx.translate(x*w,y*h);ctx.rotate(-.32);ctx.scale(r*h,r*h);
 const g=ctx.createRadialGradient(i?.7:-.7,-.65,0,0,0,1.22);
 [i?'#ddffff':'#fff7df',i?'#229fdb':'#d89953','#0a0d24','#010212'].forEach((c,j)=>g.addColorStop(j/3,c));
 const [mx,my,mz]=orbit(i);
 const satellite=()=>{ctx.fillStyle=i?'#9dbbd7':'#e1bd91';ctx.beginPath();ctx.arc(mx,-my,.134,0,Math.PI*2);ctx.fill()};
 if(mz<0)satellite();
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();
 if(!i){ctx.strokeStyle='#ffdb9977';ctx.lineWidth=.10;ctx.beginPath();ctx.ellipse(0,0,1.73,.45,0,-.5,Math.PI+.5);ctx.stroke()}
 if(mz>=0)satellite()
 ctx.restore()})
 }
}
// Direct home / blue-planet leg. Its progress never indexes the price scene.
function blueRoute(u){
 return {...bluePass(u,[.32,.71]),first:[0,0,0],speed:Math.sin(Math.PI*u)**2,travel:2*smooth(u)};
}
function paint(){
 const flyingDirect=shortcut&&duration>0;
 const travelPos=flyingDirect?pos/2:pos;
 const path=flyingDirect?blueRoute(travelPos):route(pos);
 const zoom=smooth(travelPos/.87);
 sky.style.transformOrigin=flyingDirect?'32% 71%':'72% 51%';
 sky.style.transform='scale('+ (1+zoom*2.8) +')';
 sky.style.opacity=1-smooth((travelPos-.12)/.66);
 document.body.classList.toggle('away',travelPos>=.79);
 sky.style.visibility=travelPos>=.79?'hidden':'visible';
 pages.forEach((page,i)=>{
 const d=flyingDirect?(i===1?1:Math.abs(i/2-travelPos)):Math.abs(i-pos);
 const opacity=1-smooth(d/(i?.20:.24));
 page.style.opacity=opacity;
 page.style.visibility=opacity>0?'visible':'hidden';
 page.inert=d>.06;
 });
 draw(travelPos,path);
}
function tick(now){
 if(!document.hidden){
 clock+=last?Math.min(.06,(now-last)/1000):0;
 if(duration){
 const v=clamp((now-start)/duration);
 pos=from+(target-from)*(.5-.5*Math.cos(Math.PI*v));
 if(v>=1){pos=target;duration=0;shortcut=false}
 }
 if(duration||last===0||from!==target){paint();if(!duration)from=target}
 else if(pos>0&&now-lastIdle>=32){draw(pos,route(pos));lastIdle=now}
 }
 last=now;
 if(!reduce)requestAnimationFrame(tick)
}
function go(n,direct=false){
 if(n<0||n>2||n===target)return;
 shortcut=n!==1&&((shortcut&&duration)||Math.abs(n-pos)>1);
 from=pos;target=n;start=performance.now();
 duration=reduce?0:direct||shortcut?1650:Math.max(480,Math.abs(n-pos)*2850);
 if(!duration)pos=target;
 if(direct)lock=performance.now()+150;
 document.querySelectorAll('nav a,aside a').forEach(a=>a.classList.toggle('on',a.hash==='#'+pages[target].id));
 paint()
}
function step(dir){
 if(duration&&Math.sign(target-from)===dir)return;
 if(duration&&shortcut){go(dir<0?0:2,true);return}
 go(duration?(dir<0?Math.floor(pos):Math.ceil(pos)):target+dir)
}
function canScroll(el,dir){
 const a=el.closest('article');return a&&(dir>0?a.scrollTop+a.clientHeight<a.scrollHeight-1:a.scrollTop>1)
}
document.querySelectorAll('a[href^="#"]').forEach(a=>a.onclick=e=>{e.preventDefault();go(pages.indexOf($(a.hash)),!a.matches('.next'))});
let lastDir=0;
document.addEventListener('wheel',e=>{
 if(e.ctrlKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
 const dir=Math.sign(e.deltaY);
 if(canScroll(e.target,dir))return;
 e.preventDefault();
 if(Math.abs(e.deltaY)<2)return;
 const now=performance.now(),ok=now>lock||dir!==lastDir;
 lock=now+150;
 if(ok&&Math.abs(e.deltaY)>=2){lastDir=dir;step(dir)}
},{passive:false});
let touch=null;
document.addEventListener('touchstart',e=>{
 const t=e.touches[0];touch=e.touches.length===1?[t.clientX,t.clientY,canScroll(e.target,1),canScroll(e.target,-1)]:null
},{passive:true});
document.addEventListener('touchend',e=>{
 if(!touch)return;
 const t=e.changedTouches[0],dy=touch[1]-t.clientY;
 if(Math.abs(dy)>Math.max(42,Math.abs(t.clientX-touch[0]))&&!touch[dy>0?2:3])step(Math.sign(dy));
 touch=null;
},{passive:true});
document.onkeydown=e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.matches('button,input,select,textarea'))return;
 if(['Home','End'].includes(e.key)){e.preventDefault();go(e.key==='Home'?0:2,true);return}
 const d={ArrowDown:1,PageDown:1,ArrowUp:-1,PageUp:-1,' ':e.shiftKey?-1:1}[e.key];
 if(d){e.preventDefault();const a=pages[target].querySelector('article');if(a&&canScroll(a,d))a.scrollBy(0,d*a.clientHeight*.7);else step(d)}
};
window.addEventListener('resize',()=>{resize();paint()});
resize();document.querySelectorAll('a[href="#home"]').forEach(a=>a.classList.add('on'));tick(performance.now());
})();



