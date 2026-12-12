(()=>{
const canvas=document.querySelector('.sky canvas'),main=document.querySelector('main');
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
const gl=window.THREE&&canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false});
const motionSpeed=1.2;
let time=0,last=0,draw,resize;
const stars=[],N=1700;
let seed=513;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
for(let i=0;i<N;i++)stars.push(random()*.98+.02,random()*6.283,random());
// Control points traced on the 1672 x 941 plate, ordered along each visible arm.
const lanes=[
 [55, 1700,70,1550,163,1312,280,1120,388,915,470,710,526,508,593,257,701,102,770,54,838,166,872,390,838],
 [41, 1700,284,1578,283,1460,313,1278,365,1110,431,990,465,810,540,659,597,523,666,420,716,351,781,413,813,575,822,752,790,893,744],
 [49, 1696,552,1588,661,1460,771,1250,854,1040,930,800,999,517,995,378,953,463,894,592,848,739,809,896,766,1042,708,1151,656,1235,599,1242,564,1197,546,1101,564],
 [40, 221,968,456,895,590,843,749,804,889,765,1035,712,1150,657,1237,598,1249,560,1199,544,1101,564],
 [42, 472,967,669,891,816,826,998,758,1154,683,1270,612,1316,555,1282,524,1193,523,1068,559,974,613,927,660,966,677,1070,650],
 [47, 706,947,874,849,1076,774,1244,697,1381,593,1403,522,1351,487,1211,484,1087,519,969,576,868,641,846,685,916,701,1029,681],
 [51, 908,957,1114,828,1302,723,1456,602,1518,487,1463,438,1356,426,1218,453,1049,517,900,593,772,674,739,723,795,747,923,717],
 [46, 1145,902,1305,769,1463,635,1560,529,1570,450,1512,408,1405,409,1241,439,1096,486,932,552,788,614,687,689,682,737,757,762,873,741,1025,690],
 [28, 618,705,674,731,739,749,833,739,966,704,1088,661,1171,614,1190,579,1143,579,1082,595],
 [22, 819,665,849,698,928,701,1007,678,1116,642,1162,605,1134,596,1084,611],
 [17, 1186,554,1094,570,1012,597,968,638,990,660,1053,664,1124,652,1180,615,1169,592,1123,600,1095,622]
];
// Each lane carries a continuous repeating strip of dust. The distance coordinate
// increases from the outer end to the core. Time only subtracts from that coordinate.
const fw=836,fh=471,area=fw*fh,period=4.5;
const grain=new Float32Array(128*512),noise=new Uint8Array(128*512);
for(const [cols,rows,amp] of [[2,45,.32],[4,76,.39],[7,115,.30],[14,181,.18],[29,317,.10]]){
 const grid=Float32Array.from({length:cols*rows},()=>2*random()-1);
 const fade=t=>t*t*(3-2*t);
 for(let y=0;y<512;y++){
  const v=y*rows/512,k=Math.floor(v)*cols,b=fade(v%1),l=(k+cols)%grid.length;
  for(let x=0;x<128;x++){
   const u=x*cols/128,a=fade(u%1),m=Math.floor(u),n=(m+1)%cols;
   grain[y*128+x]+=amp*((1-b)*((1-a)*grid[k+m]+a*grid[k+n])+b*((1-a)*grid[l+m]+a*grid[l+n]))
  }
 }
}
for(let i=0;i<grain.length;i++)noise[i]=Math.min(255,Math.max(0,Math.round(128+grain[i]*148)));
const weight=new Float32Array(area),entries=[],coords=[],strength=[];
lanes.forEach(([width,...path],id)=>{
 const pts=[];for(let i=0;i<path.length;i+=2)pts.push(new THREE.Vector2(path[i],path[i+1]));
 const curve=new THREE.SplineCurve(pts),len=curve.getLength(),steps=Math.ceil(len/3);
 const best=new Float32Array(area),uv=new Uint32Array(area),cells=[];
 const wavelength=width*1.04+14;
 for(let j=0;j<=steps;j++){
  const u=j/steps,{x,y}=curve.getPointAt(u),dir=curve.getTangentAt(u);

  for(let yy=Math.max(0,Math.floor((y-width)/2));yy<=Math.min(fh-1,(y+width)/2);yy++)
  for(let xx=Math.max(0,Math.floor((x-width)/2));xx<=Math.min(fw-1,(x+width)/2);xx++){
   const dx=2*xx+1-x,dy=2*yy+1-y,d=(dx*dx+dy*dy)/(width*width);
   const k=yy*fw+xx;
   if(d>=1||1-d<=best[k])continue;
   if(best[k]===0)cells.push(k);
   best[k]=1-d;
   const along=u*len+dx*dir.x+dy*dir.y,across=dy*dir.x-dx*dir.y;
   const col=Math.round(128*along/wavelength+id*39)&127;
   const row=Math.round(across*1.7+id*47)&511;
   uv[k]=(row<<7)+col;
  }
 }
 for(const k of cells){
  const at=uv[k],xx=k%fw*2,yy=Math.floor(k/fw)*2;
  const end=Math.min(1,Math.hypot(xx-pts[0].x,yy-pts[0].y)/60,Math.hypot(xx-pts.at(-1).x,yy-pts.at(-1).y)/60);
  // A narrower shoulder leaves the inter-arm space untouched.
  const w=Math.max(0,1-(1-best[k])/.46)**2*end;
  if(w<.006)continue;
  entries.push(k);coords.push(at);strength.push(w);weight[k]+=w;
 }
});
const keys=Uint32Array.from(entries),tiles=Uint16Array.from(coords);
const weights=Float32Array.from(strength,(v,i)=>v/Math.max(1,weight[keys[i]]));
const activeCells=[];
for(let k=0;k<area;k++)if(weight[k]>0)activeCells.push(k);
entries.length=coords.length=strength.length=0;
const field=new Float32Array(area),packed=new Uint8Array(area).fill(128);
// Confine the moving material to ridges in the actual plate. Calculate once,
 // before the first frame, for both WebGL and the 2D renderer.
function fitToPlate(image){
 const c=document.createElement('canvas');c.width=fw;c.height=fh;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0,fw,fh);
 const pixels=ctx.getImageData(0,0,fw,fh).data;
 const luma=new Float32Array(area),mask=new Float32Array(area);
 const clamp=x=>Math.min(1,Math.max(0,x));
 for(let k=0;k<area;k++){
  const i=k*4;
  luma[k]=pixels[i]*.28+pixels[i+1]*.54+pixels[i+2]*.18;
 }
 for(const k of activeCells){
  if(k<fw*8||k>=area-fw*8||k%fw<8||k%fw>=fw-8)continue;
  const i=k*4;
  const near=(luma[k-1]+luma[k+1]+luma[k-fw]+luma[k+fw]+luma[k]*2)/6;
  const broad=(luma[k-8*fw]+luma[k+8*fw]+luma[k-6*fw-3]+luma[k+6*fw+3]+luma[k-4]+luma[k+4])/6;
  const relief=Math.abs(near-broad)+.5*Math.abs(near-luma[k]);
  const tint=Math.abs(pixels[i]-pixels[i+2]);
  const sky=clamp((near-18)/38)*clamp((251-near)/36);
  const structure=clamp((relief-1.5)/15+.14*clamp(tint/54));
  mask[k]=sky*(.21+.79*structure);
 }
 for(let i=0;i<keys.length;i++){
  const k=keys[i];
  weights[i]*=mask[k]*.64+.09*((mask[k-1]||0)+(mask[k+1]||0)+(mask[k-fw]||0)+(mask[k+fw]||0));
 }
}
function advance(){
 const offset=128*(1-(time/(motionSpeed*period))%1),shift=Math.floor(offset),f=offset-shift;
 field.fill(0);
 for(let i=0;i<keys.length;i++){
  const t=tiles[i],row=t&65408,x=t+shift;
  const v=noise[row+(x&127)]*(1-f)+noise[row+((x+1)&127)]*f;
  field[keys[i]]+=(v-128)*weights[i];
 }
 for(let i=0;i<activeCells.length;i++){const k=activeCells[i];packed[k]=Math.min(255,Math.max(0,128+Math.round(field[k])))}
}
if(gl){
 const renderer=new THREE.WebGLRenderer({context:gl,canvas,alpha:false});
 const scene=new THREE.Scene(),camera=new THREE.Camera();
 // Upload fixed arc coordinates once. Each point contributes to one texel
 // of the low-resolution density map, including overlaps between arms.
 const target=new THREE.WebGLRenderTarget(fw,fh,{depthBuffer:false,stencilBuffer:false});
 const strip=new THREE.DataTexture(noise,128,512,THREE.RedFormat);
 strip.wrapS=THREE.RepeatWrapping;
 strip.minFilter=strip.magFilter=THREE.LinearFilter;strip.needsUpdate=true;
 const uniforms={flow:{value:target.texture},seconds:{value:0},ratio:{value:1},offsetX:{value:.6},photo:{value:null}};
 const fieldScene=new THREE.Scene();
 const phase={value:0};
 function uploadLanes(){
   const data=new Float32Array(keys.length*3);
   for(let i=0;i<keys.length;i++){
     data[3*i]=keys[i];data[3*i+1]=tiles[i];data[3*i+2]=weights[i]
   }
   const geometry=new THREE.BufferGeometry();
   geometry.setAttribute('position',new THREE.BufferAttribute(data,3));
   const material=new THREE.ShaderMaterial({uniforms:{strip:{value:strip},phase},transparent:true,
    depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform sampler2D strip;uniform float phase;
      varying float delta;
      void main(){
        float k=position.x,t=position.y;
        vec2 uv=(vec2(mod(t,128.),floor(t/128.))+.5)/vec2(128.,512.);
        delta=(texture2D(strip,uv-vec2(phase,0.)).r*255.-128.)*position.z/127.;
        vec2 xy=(vec2(mod(k,836.),floor(k/836.))+.5)/vec2(836.,471.);
        gl_Position=vec4(xy*2.-1.,0.,1.);gl_PointSize=1.;
      }`,
    fragmentShader:`varying float delta;void main(){gl_FragColor=vec4(max(delta,0.),max(-delta,0.),0.,1.);}`});
   const points=new THREE.Points(geometry,material);points.frustumCulled=false;fieldScene.add(points);
 }
 const image=new Image(),photo=new THREE.Texture(image);
 image.onload=()=>{photo.needsUpdate=true;uniforms.photo.value=photo;fitToPlate(image);uploadLanes();begin()};
 image.onerror=()=>{canvas.dataset.engine='texture-error'};
 image.src=window.galaxySource;
 photo.generateMipmaps=true;photo.minFilter=THREE.LinearMipmapLinearFilter;
 const disk=new THREE.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
 vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`
 uniform sampler2D photo,flow;
 uniform float seconds,ratio,offsetX;
 varying vec2 v;
 void main(){
   float aspect=1672./941.;
   vec2 crop=min(vec2(ratio/aspect,aspect/ratio),vec2(1.));
   vec2 uv=(v-vec2(offsetX,.5))*crop+vec2(offsetX,.5);
   vec2 channels=texture2D(flow,vec2(uv.x,1.-uv.y)).rg;
   float density=channels.r-channels.g;
   vec3 body=texture2D(photo,uv).rgb;
   vec3 color=body+body*(1.-body)*density*.86;
   float shade=1.-smoothstep(.0,.32,v.y);
   float vignette=1.-smoothstep(0.,1.,length((v-vec2(.5,.72))/vec2(.46,.22)));
   color=mix(color,vec3(.005,.024,.094),vignette*.46);
   gl_FragColor=vec4(mix(color,vec3(.012,.027,.086),shade*.73),1.);
 }`});
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),disk);
 quad.frustumCulled=false;scene.add(quad);
 const geom=new THREE.BufferGeometry();
 geom.setAttribute('position',new THREE.Float32BufferAttribute(stars,3));
 const light=new THREE.ShaderMaterial({uniforms,transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,
 vertexShader:`
 uniform float seconds,ratio,offsetX;
 varying float power;
 void main(){
 float r=position.x,q=position.z,a=position.y+seconds*(.007+.055*exp(-r*4.));
 vec2 d=vec2(cos(a),sin(a)*.274)*r;
 vec2 uv=vec2(.658,.339)+mat2(.931,.365,-.365,.931)*d/vec2(1.77683,1.);
 vec2 pivot=vec2(offsetX,.5);
 vec2 screen=pivot+(uv-pivot)/min(vec2(ratio/1.77683,1.77683/ratio),vec2(1.));
 gl_Position=vec4(screen*2.-1.,0.,1.);
 gl_PointSize=1.45+1.95*pow(q,7.);
 power=(.17+.49*q)*(.64+.36*sin(seconds*.67+position.y*37.))*smoothstep(.04,.25,r);
 }`,fragmentShader:`varying float power;void main(){vec2 p=gl_PointCoord-.5;float f=max(0.,1.-4.*dot(p,p));gl_FragColor=vec4(.89,.91,1.,power*f*f);}`});
 const pts=new THREE.Points(geom,light);pts.frustumCulled=false;scene.add(pts);
 resize=()=>{uniforms.ratio.value=innerWidth/innerHeight;uniforms.offsetX.value=innerWidth<=700?.69:.6;renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(2200000/(innerWidth*innerHeight))));renderer.setSize(innerWidth,innerHeight,false)};
 draw=()=>{
   phase.value=(time/(motionSpeed*period))%1;uniforms.seconds.value=time;
   renderer.setRenderTarget(target);renderer.render(fieldScene,camera);
   renderer.setRenderTarget(null);renderer.render(scene,camera)
 };
}else{
 const ctx=canvas.getContext('2d');
 const source=new Image();
 let base,output,active;
 resize=()=>{
  const w=canvas.width=innerWidth,h=canvas.height=innerHeight;
  const H=Math.max(h,w/1.77683),W=H*1.77683,ox=(w-W)*(w<=700?.69:.6),oy=(h-H)*.5;
  ctx.globalAlpha=1;ctx.drawImage(source,ox,oy,W,H);
  base=ctx.getImageData(0,0,w,h).data;output=ctx.getImageData(0,0,w,h);
  active=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const j=Math.floor((y-oy)*fh/H)*fw+Math.floor((x-ox)*fw/W);
   if(weight[j]>.001)active.push(y*w+x,j)
  }
  active=new Uint32Array(active);
 };
 draw=()=>{
 const w=canvas.width,h=canvas.height,H=Math.max(h,w/1.77683),W=H*1.77683,cx=W*.658+(w-W)*(w<=700?.69:.6),cy=.661*H+(h-H)*.5;
 advance();
 const dst=output.data;
 for(let i=0;i<active.length;i+=2){
  const k=active[i]*4,b=(packed[active[i+1]]-128)*.86/127;
  for(let c=k;c<k+3;c++){const r=base[c];dst[c]=r+r*(1-r/255)*b}
 }
 ctx.putImageData(output,0,0);
 ctx.fillStyle='#fff';
 for(let i=0;i<stars.length;i+=3){
 const r=stars[i],a=stars[i+1]+time*(.007+.055*Math.exp(-4*r)),x=H*r*Math.cos(a),y=.274*H*r*Math.sin(a),s=.6+stars[i+2]**6*1.5;
 ctx.globalAlpha=.45+.3*Math.sin(time*.67+stars[i+1]*37);
 ctx.fillRect(cx+.931*x-.365*y,cy-.365*x-.931*y,s,s)
 }}
 source.onload=()=>{fitToPlate(source);begin()};source.src=window.galaxySource
}
function begin(){
 resize();draw();canvas.dataset.engine=gl?'webgl':'2d';canvas.parentElement.classList.add('ready');
 window.addEventListener('resize',()=>{resize();draw()});
 if(!still)requestAnimationFrame(frame)
}
function frame(now){
 if(!document.hidden&&!document.body.classList.contains('away')){if(!last||now-last>=(gl?0:32)){time+=last?motionSpeed*Math.min(.15,(now-last)/1000):0;last=now;draw()}}else last=0
 requestAnimationFrame(frame)
}
})();
