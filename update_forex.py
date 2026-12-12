"""Build a small Vietnamese economic calendar. All timestamps stored in UTC."""
from datetime import datetime, timedelta, timezone, date
from zoneinfo import ZoneInfo
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
import re, csv, io, zipfile, json, calendar

UTC=timezone.utc
CT=ZoneInfo('America/Chicago')
ET=ZoneInfo('America/New_York')
BEA='https://www.bea.gov/news/schedule'
FRED='https://fred.stlouisfed.org'
FED='https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'
FF='https://nfs.faireconomy.media/ff_calendar_thisweek.json'
# name, series, method, group. Only US agency data for calculated fields.
ITEMS={
 'fed':('Lãi suất Fed · cận trên','DFEDTARU','rate','Fed'),
 'statement':('Tuyên bố FOMC','','','Fed'),
 'outlook':('Dự báo kinh tế của Fed','','','Fed'),
 'press':('Họp báo của Fed','','','Fed'),
 'minutes':('Biên bản họp FOMC','','','Fed'),
 'speech':('Chủ tịch Fed phát biểu','','','Fed'),
 'cpi':('CPI Mỹ · theo tháng','CPIAUCSL','mom','Lạm phát'),
 'cpiy':('CPI Mỹ · theo năm','CPIAUCNS','yoy','Lạm phát'),
 'core':('CPI lõi · theo tháng','CPILFESL','mom','Lạm phát'),
 'corey':('CPI lõi · theo năm','CPILFENS','yoy','Lạm phát'),
 'ppi':('Giá sản xuất PPI · theo tháng','PPIFIS','mom','Lạm phát'),
 'coreppi':('PPI lõi · theo tháng','','','Lạm phát'),
 'pce':('Giá PCE · theo tháng','PCEPI','mom','Lạm phát'),
 'corepce':('PCE lõi · theo tháng','PCEPILFE','mom','Lạm phát'),
 'jobs':('Việc làm phi nông nghiệp','PAYEMS','jobs','Việc làm'),
 'unrate':('Tỷ lệ thất nghiệp','UNRATE','pct','Việc làm'),
 'pay':('Thu nhập bình quân giờ · theo tháng','CES0500000003','mom','Việc làm'),
 'claims':('Đơn xin trợ cấp thất nghiệp lần đầu','ICSA','claims','Việc làm'),
 'jolts':('Vị trí tuyển dụng JOLTS','JTSJOL','jolts','Việc làm'),
 'gdp':('GDP thực · quý, quy đổi năm','','','Tăng trưởng'),
 'sales':('Doanh số bán lẻ · theo tháng','RSAFS','mom','Tiêu dùng'),
 'exauto':('Bán lẻ trừ ô tô · theo tháng','','','Tiêu dùng'),
 'ism':('PMI sản xuất ISM','','','Tăng trưởng'),
 'services':('PMI dịch vụ ISM','','','Tăng trưởng'),
 'adp':('Việc làm tư nhân ADP','','','Việc làm'),
}
NAMES={'Federal Funds Rate':'fed','FOMC Statement':'statement','FOMC Press Conference':'press','FOMC Meeting Minutes':'minutes','FOMC Economic Projections':'outlook',
'CPI m/m':'cpi','CPI y/y':'cpiy','Core CPI m/m':'core','Core CPI y/y':'corey','PPI m/m':'ppi','Core PPI m/m':'coreppi','Core PCE Price Index m/m':'corepce','PCE Price Index m/m':'pce',
'Non-Farm Employment Change':'jobs','Unemployment Rate':'unrate','Average Hourly Earnings m/m':'pay','Unemployment Claims':'claims','JOLTS Job Openings':'jolts',
'Advance GDP q/q':'gdp','Prelim GDP q/q':'gdp','Final GDP q/q':'gdp','Retail Sales m/m':'sales','Core Retail Sales m/m':'exauto',
'ISM Manufacturing PMI':'ism','ISM Services PMI':'services','ADP Non-Farm Employment Change':'adp'}
RELEASES={10:['cpi','cpiy','core','corey'],46:['ppi'],50:['jobs','unrate','pay'],9:['sales'],180:['claims'],192:['jolts']}
def fetch(url):
    req=Request(url,headers={'User-Agent':'VuTruTrading/1.0 (+https://tradehanghoamxv.github.io/)'})
    with urlopen(req,timeout=20) as r:
        return r.read(5000000)
def month(d,offset):
    y,m=divmod(d.year*12+d.month-1+offset,12)
    return date(y,m+1,1)
def stamp(dt):
    return dt.astimezone(UTC).replace(microsecond=0).isoformat().replace('+00:00','Z')
def fred_schedule(raw,rid):
    text=raw.decode()
    if 'US Central Time' not in text: raise ValueError('unknown calendar format')
    day=None
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>',text,re.S):
        d=re.search(r'\w+ (\w+ \d{1,2}, 20\d\d)</span>',row)
        if d: day=datetime.strptime(d[1],'%B %d, %Y').date()
        if day and f'href="/release?rid={rid}"' in row:
            t=re.search(r'(\d+:\d\d [ap]m)',row,re.I)
            if not t:continue
            dt=datetime.combine(day,datetime.strptime(t[1],'%I:%M %p').time(),CT)
            for key in RELEASES[rid]:
                yield key,dt,FRED+f'/release?rid={rid}',None
def bea_schedule(raw):
    text=re.sub(r'\r?\n[ \t]','',raw.decode())
    if 'BEGIN:VEVENT' not in text:raise ValueError('missing BEA events')
    for entry in text.split('BEGIN:VEVENT')[1:]:
        t=re.search(r'DTSTART[^:]*:(\d{8}T\d{6}Z)',entry)
        if not t:continue
        dt=datetime.strptime(t[1],'%Y%m%dT%H%M%SZ').replace(tzinfo=UTC)
        ref=re.search(r'SUMMARY:Personal Income and Outlays[^\n]*?([A-Za-z]+ 20\d\d)',entry)
        if ref:
            for k in ['corepce','pce']:yield k,dt,BEA,datetime.strptime(ref[1],'%B %Y').date()
        if re.search(r'SUMMARY:(GDP \(|Gross Domestic Product[^\n]*(?:Quarter|Estimate))',entry):
            yield 'gdp',dt,BEA,None
def fed_schedule(raw):
    text=raw.decode()
    years=re.split(r'>(20\d\d) FOMC Meetings<',text)
    if len(years)<3:raise ValueError('FOMC year missing')
    for y,body in zip(years[1::2],years[2::2]):
        for m,d in re.findall(r'fomc-meeting__month[^>]*>\s*<strong>([^<]+)</strong>.*?fomc-meeting__date[^>]*>([^<]+)',body,re.S):
            name=m.split('/')[-1].strip()[:3]
            if name not in calendar.month_abbr or not re.findall(r'\d+',d):continue
            day=int(re.findall(r'\d+',d)[-1])
            dt=datetime(int(y),list(calendar.month_abbr).index(name),day,14,tzinfo=ET)
            yield 'fed',dt,FED,None
            yield 'press',dt+timedelta(minutes=30),FED,None
def read_series(blob):
    if blob.startswith(b'PK'):
        z=zipfile.ZipFile(io.BytesIO(blob))
        files=[z.read(n) for n in z.namelist() if n.endswith('.csv') and z.getinfo(n).file_size<4000000]
    else:files=[blob]
    out={}
    for f in files:
        rows=csv.DictReader(io.StringIO(f.decode('utf-8-sig')))
        if 'observation_date' not in (rows.fieldnames or []):raise ValueError('missing FRED observations')
        for row in rows:
            d=date.fromisoformat(row.pop('observation_date'))
            for k,v in row.items():
                if v and v!='.':out.setdefault(k,{})[d]=Decimal(v)
    return out
def display(n,places=1):
    v=n.quantize(Decimal(1).scaleb(-places),rounding=ROUND_HALF_UP)
    return str(v if v else abs(v))+'%'
def result(vals,kind,d):
    try:
        n=vals[d]
        if kind=='rate':return display(n,2)
        if kind=='pct':return display(n)
        if kind=='claims':return f'{n/1000:g}K'
        if kind=='jobs':return f'{n-vals[month(d,-1)]:g}K'
        if kind=='jolts':return f'{n/1000:.2f}M'
        if kind in ('mom','yoy'):return display((n/vals[month(d,-12 if kind=='yoy' else -1)]-1)*100)
    except (KeyError,ZeroDivisionError):pass
    return ''
def build(now,old):
    today=now.astimezone(ET).date()
    urls={'ff':FF,'fed':FED,'bea':BEA+'/ics/online-calendar-subscription.ics'}
    for rid in RELEASES:
        urls[str(rid)]=FRED+f'/releases/calendar?rid={rid}&view=week&vs={today}&ve={today+timedelta(days=28)}'
    for j,ids in enumerate(['CPIAUCSL,CPILFESL,CPIAUCNS,CPILFENS,PAYEMS,UNRATE,DFEDTARU,PCEPILFE,PCEPI,ICSA','PPIFIS,RSAFS,JTSJOL,CES0500000003']):
        urls['values'+str(j)]=FRED+'/graph/fredgraph.csv?id='+ids+'&cosd='+str(month(today,-18))
    def download(pair):
        key,url=pair
        try:return key,fetch(url)
        except Exception as exc:
            print('Unavailable:',key,str(exc));return key,None
    with ThreadPoolExecutor(3) as pool:raw=dict(pool.map(download,urls.items()))
    series={};events={};ok=set()
    def put(k,dt,url,ref,src,estimate='',prior='',impact=None):
        day=dt.astimezone(ET).date()
        if not now<dt<=now+timedelta(days=28):return
        key=(k,day.isoformat())
        if key in events and src=='ff':
            events[key].update(forecast=estimate,previous=prior,impact=impact)
            if events[key]['source']=='fed':events[key]['at']=stamp(dt);events[key]['tentative']=False
            return
        events[key]=dict(id=k,at=stamp(dt),title=ITEMS[k][0],group=ITEMS[k][3],source=src,url=url,
                         forecast=estimate,previous=prior,impact=impact,ref=str(ref or ''),tentative=src=='fed')
    for src,blob in raw.items():
        if not blob or src=='ff':continue
        try:
            if src.startswith('values'):series.update(read_series(blob))
            else:
                parser=bea_schedule(blob) if src=='bea' else fed_schedule(blob) if src=='fed' else fred_schedule(blob,int(src))
                for item in list(parser):put(*item,src)
            ok.add(src)
        except Exception as e:print('Invalid source:',src,e)
    try:
        weekly=json.loads(raw['ff'])
        if not isinstance(weekly,list) or not weekly:raise ValueError('empty week')
        for row in weekly:
            if row['country']!='USD':continue
            k=NAMES.get(row['title'])
            if re.fullmatch(r'Fed Chair .+ Speaks',row['title']) and row['impact']=='High':k='speech'
            if not k:continue
            if k in ('claims','adp','speech') and row.get('impact')=='Low':
                day=datetime.fromisoformat(row['date']).astimezone(ET).date()
                events.pop((k,str(day)),None);continue
            dt=datetime.fromisoformat(row['date'])
            if not dt.tzinfo:continue
            impact=row.get('impact')
            put(k,dt,FF,None,'ff',row.get('forecast') or '',row.get('previous') or '',
                impact if impact in ('High','Medium','Low') else None)
        ok.add('ff')
    except Exception as e:print('Weekly calendar unavailable:',e)
    if not events or len(ok.intersection({'bea','ff','10','46','9','50','fed'}))<2:raise RuntimeError('No usable schedule. Keeping last good version.')
    for prev in old.get('events',[]):
        dt=datetime.fromisoformat(prev['at'])
        if not now<dt<=now+timedelta(days=28):continue
        key=(prev['id'],str(dt.astimezone(ET).date()))
        if key not in events and prev['source'] not in ok:
            events[key]=dict(prev,cached=True)
        if key in events and events[key]['at']==prev['at'] and 'ff' not in ok:
            for field in ['forecast','previous','impact']:
                if prev.get(field):events[key][field]=prev[field]
    for (k,day),event in events.items():
        d=date.fromisoformat(day);sid,kind=ITEMS[k][1:3]
        if not sid or event.get('cached'):continue
        vals=series.get(sid,{})
        ref=date.fromisoformat(event['ref']) if event['ref'] else month(d,-2 if kind in ('jolts',) or k in ('pce','corepce') else -1)
        before=month(ref,-1)
        if kind=='claims':
            ref=d-timedelta(days=(d.weekday()-5)%7 or 7);before=ref-timedelta(days=7)
        elif kind=='rate':ref=d+timedelta(days=1);before=d
        event['period']=ref.strftime('%d/%m/%Y' if kind=='claims' else '%m/%Y') if kind!='rate' else ''
        if not event['previous']:
            if kind=='rate' and vals and max(vals)>today-timedelta(days=6):
                event['previous']=result(vals,kind,max(vals))
            else:event['previous']=result(vals,kind,before)
        if event['previous'] and not event.get('forecast'):
            event['resultUrl']=FRED+'/series/'+sid
    for event in events.values():
        event.pop('actual',None)
        event.pop('ref',None)
    # A partial outage must not wipe out an otherwise useful future schedule.
    if not events:raise RuntimeError('Empty calendar')
    return {'updatedAt':stamp(now),'missing':sorted(set(urls)-ok),'events':sorted(events.values(),key=lambda e:(e['at'],list(ITEMS).index(e['id'])))}
if __name__=='__main__':
    path=Path('forex.json')
    old=json.loads(path.read_text(encoding='utf8')) if path.exists() else {}
    data=build(datetime.now(UTC),old)
    print(len(data['events']),'events. Missing:',data['missing'])
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
