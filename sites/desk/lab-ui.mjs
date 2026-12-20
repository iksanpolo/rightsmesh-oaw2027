import * as model from './lab-model.mjs';
import {normalize,run,receipt,digest} from './lab-core.mjs';

const host=document.querySelector('#investigation');
const root=host.attachShadow({mode:'open'});
function add(parent,tag,text,cls){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  parent.append(node);
  return node;
}
function button(parent,label,fn,cls){
  const b=add(parent,'button',label,cls);
  b.type='button'; b.onclick=fn;
  return b;
}
const css=add(root,'link');
css.rel='stylesheet';css.href=new URL('./lab-style.css',import.meta.url);
const panel=add(root,'details');
const summary=add(panel,'summary');

add(summary,'strong',model.title);
add(summary,'span','Open lab ↗');
panel.open=location.hash==='#investigation';
const body=add(panel,'div',undefined,'body');
add(body,'p',model.intro);
const desk=!!model.cases;
const state=normalize(),inputs={},outputs={};
const workspace=add(body,'div',undefined,'workspace');
const controls=add(workspace,'section',undefined,'controls');
add(controls,'h2','Scenario');
const form=add(controls,'div',undefined,'form');
const SVG_NS='http://www.w3.org/2000/svg';
function svgEl(parent,tag,attrs={},text){
  const node=document.createElementNS(SVG_NS,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
  if(text!==undefined)node.textContent=text;
  parent.append(node);
  return node;
}
function renderAgentFlow(graph,data,checks,pending,names){
  graph.replaceChildren();
  const peers=data.evidence;
  const h=Math.max(120,peers.length*54+24);
  const svg=svgEl(graph,'svg',{viewBox:`0 0 640 ${h}`,class:'flow-svg',role:'img','aria-label':'Agent network evidence flow'});
  const hubY=h/2;
  peers.forEach(({peer},idx)=>{
    const y=peers.length===1?hubY:34+idx*((h-68)/(peers.length-1));
    const status=pending[peer]?'Checking…':(checks[peer]||'Local only');
    const kind=pending[peer]?'checking':status.startsWith('Matches')?'match':checks[peer]?'warning':'local';
    const d=`M 204 ${y} C 315 ${y}, 345 ${hubY}, 442 ${hubY}`;
    svgEl(svg,'path',{d,class:'wire-track'});
    svgEl(svg,'path',{d,class:'wire-stream '+kind});
    svgEl(svg,'circle',{cx:442,cy:hubY,r:4,class:'wire-dot '+kind});
    const g=svgEl(svg,'g',{class:'node-peer '+kind});
    svgEl(g,'rect',{x:12,y:y-21,width:192,height:42,rx:6});
    svgEl(g,'text',{x:24,y:y-4,class:'node-title'},names[peer]);
    svgEl(g,'text',{x:24,y:y+12,class:'node-sub'},status.split(' · ')[0]);
  });
  const hub=svgEl(svg,'g',{class:'node-hub'});
  svgEl(hub,'rect',{x:442,y:hubY-32,width:186,height:64,rx:8});
  svgEl(hub,'text',{x:535,y:hubY-5,'text-anchor':'middle',class:'hub-title'},'RightsMesh Desk');
  svgEl(hub,'text',{x:535,y:hubY+15,'text-anchor':'middle',class:'hub-sub'},`${peers.length} model ${peers.length===1?'source':'sources'} · 0 verified`);
  add(graph,'strong','Desk · '+peers.length+' model sources · 0 verified issuers','graph-caption');
}
function renderLifecycleFlow(container,data,state){
  const card=add(container,'div',undefined,'viz-card viz-lifecycle');
  const head=add(card,'div',undefined,'viz-head');
  add(head,'small','Data lifecycle flow');
  add(head,'span','Day '+state.day+' · '+(state.action==='close'?'Account closed':state.action==='pause'?'Deactivated only':'Consent withdrawn'));
  const grid=add(card,'div',undefined,'lifecycle-grid');
  const limits=[30,90,180,0];
  data.rows.forEach(([label,status],i)=>{
    const item=add(grid,'div',undefined,'chamber');
    const notStarted=status.startsWith('Clock not');
    const reached=status.startsWith('Window reached');
    const unknown=status==='Unknown';
    const kind=unknown?'unknown':notStarted?'waiting':reached?'reached':'active';
    item.classList.add(kind);
    const top=add(item,'div',undefined,'chamber-top');
    add(top,'b',label);
    add(top,'span',status,'chamber-badge');
    const track=add(item,'div',undefined,'chamber-track');
    const fill=add(track,'div',undefined,'chamber-fill');
    const pct=unknown?100:notStarted?0:Math.min(100,Math.round((state.day/limits[i])*100));
    fill.style.width=pct+'%';
  });
}
function renderConsentFlow(container,state){
  const card=add(container,'div',undefined,'viz-card viz-consent');
  const head=add(card,'div',undefined,'viz-head');
  add(head,'small','Live consent data flow');
  const analyticsOn=state.analytics==='on';
  const profileOn=state.profile==='on';
  const shareOn=profileOn&&state.share==='on';
  const adsOn=profileOn&&state.ads==='on';
  add(head,'span',[analyticsOn,profileOn,shareOn,adsOn].filter(Boolean).length+' of 4 optional paths flowing');
  const svg=svgEl(card,'svg',{viewBox:'0 0 640 186',class:'flow-svg',role:'img','aria-label':'Consent data flow diagram'});
  const wire=(d,kind,cutX,cutY)=>{
    svgEl(svg,'path',{d,class:'wire-track'+(kind==='blocked'?' blocked':'')});
    if(kind!=='blocked')svgEl(svg,'path',{d,class:'wire-stream '+kind});
    else if(cutX!==undefined){
      svgEl(svg,'circle',{cx:cutX,cy:cutY,r:8,class:'cut-pill'});
      svgEl(svg,'text',{x:cutX,y:cutY+3.5,'text-anchor':'middle',class:'cut-x'},'×');
    }
  };
  wire('M 126 93 C 168 93, 178 32, 224 32',analyticsOn?'match':'blocked',176,58);
  wire('M 126 93 L 224 93',profileOn?'match':'blocked',176,93);
  wire('M 126 93 C 168 93, 178 154, 224 154','essential');
  wire('M 392 93 C 424 93, 434 56, 466 56',shareOn?'match':'blocked',430,72);
  wire('M 392 93 C 424 93, 434 128, 466 128',adsOn?'match':'blocked',430,112);
  const box=(x,y,w,h,title,sub,cls)=>{
    const g=svgEl(svg,'g',{class:'node-peer '+cls});
    svgEl(g,'rect',{x,y,width:w,height:h,rx:6});
    svgEl(g,'text',{x:x+10,y:y+18,class:'node-title'},title);
    svgEl(g,'text',{x:x+10,y:y+33,class:'node-sub'},sub);
  };
  box(10,70,116,46,'Your Visit','Clicks & choice','local');
  box(224,10,168,44,'Analytics',analyticsOn?'Flowing':'Blocked',analyticsOn?'match':'blocked');
  box(224,71,168,44,'Audience Profile',profileOn?'Cycling inferred':'Stopped',profileOn?'match':'blocked');
  box(224,132,168,44,'Essential Security','Fraud & consent log','essential');
  box(466,34,164,44,'Partner Sharing',shareOn?'Active':'Cut off',shareOn?'match':'blocked');
  box(466,106,164,44,'Personalized Ads',adsOn?'Targeted':'Contextual only',adsOn?'match':'blocked');
}
function renderClockFlow(container,data,state){
  const card=add(container,'div',undefined,'viz-card viz-clock');
  const head=add(card,'div',undefined,'viz-head');
  add(head,'small','Dispute timeline');
  add(head,'span','Step '+state.stage+' of 3');
  const rail=add(card,'div',undefined,'clock-rail');
  const steps=[
    {label:'01 Receipt',val:data.rows[0][1],warn:data.rows[0][1]==='Unconfirmed',active:state.stage>=1},
    {label:'02 Company target',val:data.proposedDate||'Pending',warn:Boolean(data.proposedDate&&data.ceiling&&data.proposedDate>data.ceiling),active:state.stage>=2},
    {label:'03 Ceiling & notice',val:state.stage>=3?(data.ceiling||'Unknown'):'Pending',warn:state.stage>=3&&(state.notice!=='reason'||!data.ceiling),active:state.stage>=3}
  ];
  steps.forEach(s=>{
    const node=add(rail,'div',undefined,'clock-node'+(s.active?' active':'')+(s.warn?' warn':''));
    add(node,'small',s.label);
    add(node,'strong',s.val);
  });
}
let timer,controller=new AbortController(),checks={},pending={},revision=0;
function stop(){clearInterval(timer);timer=null;if(play)play.textContent='▶ Play'}
for(const [key,[name,options,max]] of Object.entries(model.controls)){
  const label=add(form,'label',name);
  if(key==='stage')label.hidden=true;
  const range=typeof options==='number';
  const node=inputs[key]=add(label,range?'input':'select');
  if(range){
    node.type='range';node.min=options;node.max=max;
    outputs[key]=add(label,'output');
  }else for(const [value,text] of Object.entries(options))node.add(new Option(text,value));
  node.oninput=()=>{
    stop();
    state[key]=range?Number(node.value):node.value;
    if(key==='story'){state.fork='original';state.stage=1}
    render();
  };
}
const bar=add(controls,'div',undefined,'bar');
let play,prev,next;
if(inputs.stage){
  const last=Number(inputs.stage.max);
  prev=button(bar,'← Back',()=>{stop();state.stage--;render()});
  play=button(bar,'▶ Play',()=>{
    if(timer)return stop();
    if(state.stage===last){state.stage=1;render()}
    play.textContent='Pause';
    timer=setInterval(()=>{state.stage++;render();if(state.stage===last)stop()},4000);
  });
  next=button(bar,'Next →',()=>{stop();state.stage++;render()},'primary');
}
if(inputs.ads)for(const [value,label] of [['on','Accept all'],['off','Reject optional']])
  button(bar,label,()=>{for(const k in inputs)state[k]=value;render()});
button(bar,'Reset',()=>{stop();checks={};Object.assign(state,normalize());render()});
let progress;
if(desk && host.dataset.offline!=='true'){
  add(controls,'h3','One case, four sites');
  add(controls,'p','Desk compares retention at Northstar, ad choices at VeloGrid and response dates at StatuteClock. Start with local examples, then approve each source check separately.','note');
  button(controls,'Compare all three sources',()=>{
    stop();
    state.stage=5;
    render();
    const heading=result.querySelector('h3');
    heading.tabIndex=-1;
    heading.focus();
  },'primary');
  progress=add(controls,'p',undefined,'note');
  progress.role='status';
}
function updateProgress(){
  if(!progress)return;
  const peers=Object.keys(model.names);
  const matched=peers.filter(peer=>checks[peer]?.startsWith('Matches peer')).length;
  progress.textContent=matched+' of '+peers.length+' simulations matched. '+
    (matched===peers.length?'Download the practice report to keep the comparison.':'Use the Check buttons in the evidence trail.');
}
const findings=add(workspace,'section',undefined,'findings');
const map=add(findings,'div',undefined,'map');
const result=add(findings,'div');
const foot=add(body,'div',undefined,'bar');
const report=add(body,'p');
report.role='status';
button(foot,desk?'Download practice report':'Download simulation receipt',async()=>{
  stop();
  const rev=revision;
  const record={...(await receipt(state)).record,checks:{...checks}};
  const sha256=await digest(record);
  if(rev!==revision)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({record,sha256},null,2)],{type:'application/json'}));
  a.download='rightsmesh-practice.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  report.textContent='Practice only · SHA-256 '+sha256+'. This checksum does not prove identity.';
});
const verifier=add(body,'details');
add(verifier,'summary','Check a practice file');
add(verifier,'p','Select only a practice file exported here. This compares the checksum and the current model locally. It does not authenticate the author or confirm past peer checks.');
const file=add(verifier,'input');
file.type='file';file.accept='.json';file.setAttribute('aria-label','Practice JSON');
const feedback=add(verifier,'p');feedback.role='status';
file.onchange=async()=>{
  const item=file.files[0];file.value='';
  if(!item)return;
  try{
    if(item.size>65536)throw Error();
    const {record,sha256}=JSON.parse(await item.text());
    if(await digest(record)!==sha256)throw Error();
    const expected=await receipt(record.input);
    const {checks,...core}=record;
    if(await digest(core)!==expected.sha256)throw Error();
    feedback.textContent='Checksum and model match. Issuer unverified. Peer checks excluded from model comparison.';
  }catch{feedback.textContent='Cannot confirm this file. Check its size, contents and source simulator.'}
};
add(body,'p','Fictional data only. No request is sent or account changed. Downloads are unencrypted.','note');
panel.ontoggle=()=>{if(!panel.open)stop()};
let previousRows = new Map();
function render(){
  controller.abort();controller=new AbortController();pending={};report.textContent='';
  const branch=state.story+':'+state.fork;
  if(map.dataset.branch!==branch){checks={};pending={}}
  map.dataset.branch=branch;
  const rev=++revision;
  if(desk)inputs.fork.options[1].textContent=model.cases[state.story][2];
  for(const [key,node] of Object.entries(inputs)){
    node.value=state[key];
    if(outputs[key])outputs[key].value=state[key]+' / '+node.max;
  }
  if(prev){prev.disabled=state.stage===1;next.disabled=state.stage===Number(inputs.stage.max)}
  const data=run(state);
  const restoreStepFocus = map.contains(root.activeElement);
  map.replaceChildren();
  if(inputs.stage){
    const labels=desk?['Claim','Cloud','Ads','Clock','Review']:['Receipt','Target','Notice'];
    const path=add(map,'div',undefined,'path');
    labels.forEach((name,index)=>{
      const step=index+1;
      const b=button(path,step+' · '+name,()=>{stop();state.stage=step;render()},
        step<state.stage?'done':step===state.stage?'current':'');
      if(step===state.stage){
        b.setAttribute('aria-current','step');
        if(restoreStepFocus)b.focus({preventScroll:true});
      }
    });
    if(desk){
      for(const key of Object.keys(checks))if(!data.evidence.some(e=>e.peer===key))delete checks[key];
    }
  }
  updateProgress();
  result.replaceChildren();
  const lead=add(result,'div',undefined,'lead');
  lead.setAttribute('aria-live','polite');
  add(lead,'small',data.source);
  add(lead,'strong',data.headline);
  add(lead,'p',data.next);
  if(desk){
    const other=run({...state,fork:state.fork==='original'?'alternate':'original'});
    const forkStep={ghost:2,tracker:3,promise:4,missing:4,silent:4}[state.story];
    if(state.stage<forkStep)add(lead,'p','The branches diverge at exhibit '+forkStep+'.','other');
    else{
      const contrast=add(lead,'div',undefined,'contrast');
      for(const [key,value] of [['original',state.fork==='original'?data:other],['alternate',state.fork==='alternate'?data:other]]){
        const cell=add(contrast,'div',undefined,state.fork===key?'active':'');
        add(cell,'small',key==='original'?'Original':model.cases[state.story][2]);
        add(cell,'p',value.rows[state.stage===5?4:forkStep-1][1]);
      }
    }
    add(result,'h3','Evidence trail');
    add(result,'p',host.dataset.offline==='true'?'Offline examples only. Peer checks are available in the four-site build.':'Local models → Desk review. Checking a source runs its public simulator after approval. Matching results are not independent proof of company action.','note');
  }
  if(desk && data.evidence.length){
    const graph=add(result,'div',undefined,'graph');
    const draw=()=>{renderAgentFlow(graph,data,checks,pending,model.names);updateProgress()};
    draw();graph.update=draw;
  }
  if(inputs.day)renderLifecycleFlow(result,data,state);
  else if(inputs.ads)renderConsentFlow(result,state);
  else if(inputs.stage && !desk)renderClockFlow(result,data,state);
  const list=add(result,'ol');
  const currentRows = new Map();
  data.rows.forEach(([source,status,detail],i)=>{
    const row=add(list,'li');
    const signature = JSON.stringify([status,detail]);
    currentRows.set(source,signature);
    add(row,'b',source);
    const info=add(row,'div');
    if(previousRows.has(source) && previousRows.get(source)!==signature){
      row.classList.add('changed');
      add(info,'small','Changed in this view','change-label');
    }
    add(info,'strong',status);add(info,'p',detail);
    if(inputs.day && i<3){
      const days=[30,90,180][i];
      const progress=add(info,'progress');
      progress.max=days;
      progress.value=status.startsWith('Clock not')?0:Math.min(days,state.day);
      progress.setAttribute('aria-label',source+' · model days elapsed');
    }
    if(inputs.ads&&i<6)row.classList.add(status.endsWith('Off')?'off':'on');
    const exhibit=data.evidence?.[i-1];
    if(exhibit){
      const details=add(info,'details');
      add(details,'summary','Inspect source');
      for(const [k,v,note] of exhibit.result.rows)add(details,'p',k+' · '+v+' · '+note);
      add(details,'small',exhibit.result.source);
      const label=add(info,'p',(checks[exhibit.peer]||'Local only')+' · issuer unverified','note');
      if(host.dataset.offline==='true'){
        label.textContent='Offline model · issuer unverified';
        return;
      }
      const b=button(info,'Check '+model.names[exhibit.peer],async()=>{
        stop();b.disabled=true;label.textContent='Checking…';
        delete checks[exhibit.peer];
        pending[exhibit.peer]=true;
        result.querySelector('.graph')?.update?.();
        try{
          const {check}=await import('./lab-link.mjs');
          if(rev!==revision)return;
          const answer=await check(exhibit,controller.signal);
          if(rev!==revision)return;
          delete pending[exhibit.peer];
          checks[exhibit.peer]=answer;
          result.querySelector('.graph')?.update?.();
          label.textContent=answer+' · issuer unverified';
          label.className=answer.startsWith('Matches')?'match':'warning';
        }catch{if(rev!==revision)return;delete pending[exhibit.peer];result.querySelector('.graph')?.update?.();label.textContent='Unavailable · local only'}
        finally{b.disabled=false}
      });
    }
  });
  previousRows = currentRows;
}
render();

// Only the case card carries a selection. Ordinary navigation preserves lab progress.
if(desk) document.querySelector('.hero-card-cta')?.addEventListener('click',event=>{
  if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const story=document.querySelector('.hero-card [data-preset][aria-pressed="true"]')?.dataset.preset;
  if(!Object.hasOwn(model.cases,story)) return;
  panel.open=true;
  inputs.story.value=story;
  inputs.story.dispatchEvent(new Event('input'));
});
