(()=>{
const $=id=>document.getElementById('fx-'+id);
const zone='Asia/Ho_Chi_Minh';
const fmt=options=>new Intl.DateTimeFormat('vi-VN',{timeZone:zone,...options});
const dayFormat=fmt({month:'2-digit',day:'2-digit'}),date={format:d=>dayFormat.format(d).replaceAll('-','/')},hour=fmt({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const size=()=>innerWidth<=920||innerHeight<760?4:5;
const pad=x=>String(x).padStart(2,'0');
let state=initialCalendar,page=0,events=[],failed=false,busy=false;
function el(tag,text,cls){
 const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n
}
function link(text,url){
 const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a
}
// Editorial USD volatility ratings. External calendar updates never override them.
const usdImpact={
 fed:'High',statement:'High',outlook:'High',press:'High',minutes:'Medium',speech:'Medium',
 cpi:'High',cpiy:'High',core:'High',corey:'High',ppi:'Medium',coreppi:'Medium',
 pce:'High',corepce:'High',jobs:'High',unrate:'High',pay:'High',claims:'Medium',
 jolts:'Medium',gdp:'High',sales:'High',exauto:'High',ism:'Medium',services:'Medium',adp:'Medium'
};
function impact(level){
 const labels={High:'Cao',Medium:'Trung bình',Low:'Thấp'};
 const code=Object.hasOwn(labels,level)?level:'Unknown';
 const badge=el('span',labels[code]||'Chưa rõ','fx-impact '+code);
 badge.title=code==='Unknown'?'Chưa có xếp hạng cho lần công bố này':'Tác động dự kiến lên USD · Vũ Trụ Trading';
 if(code==='High'){
  const duel=el('span','','fx-duel');
  duel.setAttribute('aria-hidden','true');
  duel.append(el('i','','bull'),el('i','','bear'));
  badge.prepend(duel)
 }
 return badge
}
$('samples').append(...['High','Medium','Low'].map(impact));
function draw(){
 const now=Date.now();
 events=state.events.filter(e=>Date.parse(e.at)>now).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 const n=size(),last=Math.max(0,Math.ceil(events.length/n)-1);
 page=Math.min(page,last);
 const list=$('events');list.replaceChildren();
 if(!events.length)list.append(el('p','Chưa có lịch phù hợp trong 28 ngày tới.'));
 for(const e of events.slice(page*n,page*n+n)){
  const dt=new Date(e.at),r=el('div','','fx-grid fx-event'+(e.at===events[0].at?' soon':''));
  const at=el('time',hour.format(dt));at.dateTime=e.at;at.append(el('small',date.format(dt)));
  const desc=el('div','');
  const source=e.source==='ff'?'Forex Factory':e.source==='fed'?'Fed':e.source==='bea'?'BEA':'FRED';
  const title=link(e.title,e.url);title.title='Mở nguồn lịch · '+source;
  desc.append(title,el('small',[e.group,e.period,e.tentative?'Giờ dự kiến':'',e.cached?'Lịch lưu':''].filter(Boolean).join(' · ')));
  const forecast=el('span',e.forecast||'—',e.forecast?'':'fx-empty');
  const prev=e.resultUrl&&e.previous?link(e.previous,e.resultUrl):el('span',e.previous||'—',e.previous?'':'fx-empty');
  r.append(at,desc,impact(usdImpact[e.id]),forecast,prev);list.append(r)
 }
 $('calendar').disabled=!events.length;
 $('nav').hidden=last===0;
 $('count').textContent=(page*n+1)+'–'+Math.min(page*n+n,events.length)+' / '+events.length;
 $('prev').disabled=page===0;$('more').disabled=page===last;
 $('next').replaceChildren();
 if(events.length){
  const first=events[0],dt=new Date(first.at);
  $('next').append(el('strong','Tin gần nhất · '+date.format(dt)+' lúc '+hour.format(dt)),el('time',''))
 }else $('next').textContent='Đang chờ lịch mới';
 tick()
}
function tick(){
 const now=Date.now(),ts=new Date(state.updatedAt);
 const stale=now-ts>6*3600000;
 const warning=stale?'Lịch có thể đã cũ':failed?'Đang dùng lịch đã lưu':state.missing.length?'Thiếu một số nguồn':'';
 if($('title').title!==warning)$('title').title=warning;
 if($('next').dataset.warning!==warning)$('next').dataset.warning=warning;
 if(!events.length)return;
 const seconds=Math.ceil((Date.parse(events[0].at)-now)/1000);
 if(seconds<=0){page=0;draw();return}
 const days=Math.floor(seconds/86400);
 $('next').querySelector('time').textContent='Còn '+(days?days+' ngày ':'')+[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(pad).join(':')
}
$('prev').onclick=()=>{page--;draw()};$('more').onclick=()=>{page++;draw()};
$('calendar').onclick=()=>{
 const compact=s=>s.replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vu Tru Trading//Tin Forex//VI'];
 for(const e of events.filter(x=>Date.parse(x.at)>Date.now())){
  const stamp=compact(e.at);
  lines.push('BEGIN:VEVENT','UID:'+e.id+'-'+stamp+'@tradehanghoamxv.github.io','DTSTAMP:'+compact(state.updatedAt),'DTSTART:'+stamp,
   'SUMMARY:'+e.title.replace(/([,;])/g,'\\$1'),'URL:'+e.url,'END:VEVENT')
 }
 lines.push('END:VCALENDAR');
 const href=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}));
 const a=document.createElement('a');a.href=href;a.download='Tin-Forex.ics';a.click();setTimeout(()=>URL.revokeObjectURL(href),5000)
};
async function refresh(){
 if(busy||document.hidden||!location.protocol.startsWith('http'))return;
 busy=true;
 try{
  // GitHub Actions bot commits can precede the public Pages build.
  const endpoints=['https://raw.githubusercontent.com/tradehanghoaMXV/tradehanghoamxv.github.io/main/forex.json','forex.json'];
  let latest=null;
  for(const path of endpoints){
   try{
    const res=await fetch(path+'?t='+Math.floor(Date.now()/300000),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
    if(!res.ok)continue;
    const next=await res.json();
    if(!Array.isArray(next.events)||!Date.parse(next.updatedAt)||!next.events.every(e=>Date.parse(e.at)&&/^https:\/\/(fred\.stlouisfed\.org|www\.bea\.gov|www\.federalreserve\.gov|nfs\.faireconomy\.media)\//.test(e.url)&&(!e.resultUrl||e.resultUrl.startsWith('https://fred.stlouisfed.org/series/'))))continue;
    if(!latest||Date.parse(next.updatedAt)>Date.parse(latest.updatedAt))latest=next;
    if(Date.now()-Date.parse(latest.updatedAt)<6*3600000)break;
   }catch{}
  }
  if(!latest)throw Error();
  failed=false;
  if(Date.parse(latest.updatedAt)>Date.parse(state.updatedAt)){state=latest;draw()}
 }catch{failed=true}finally{busy=false;tick()}
}
draw();refresh();setInterval(refresh,300000);
setInterval(()=>{if(!document.hidden)tick()},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();refresh()}});
window.addEventListener('resize',draw)
})();
