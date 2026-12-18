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
let timer,controller=new AbortController(),checks={},revision=0;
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
button(bar,'Reset',()=>{stop();Object.assign(state,normalize());render()});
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
  controller.abort();controller=new AbortController();report.textContent='';
  const branch=state.story+':'+state.fork;
  if(map.dataset.branch!==branch)checks={};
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
    function draw(){
      graph.replaceChildren();
      for(const {peer} of data.evidence){
        const node=add(graph,'div');
        const status=checks[peer]||'Local only';
        add(node,'b',model.names[peer]);
        add(node,'span',' ↓ '+status.split(' · ')[0],status.startsWith('Matches')?'match':checks[peer]?'warning':'');
      }
      add(graph,'strong','Desk · '+data.evidence.length+' model sources · 0 verified issuers');
    }
    draw();graph.update=draw;
  }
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
        try{
          const {check}=await import('./lab-link.mjs');
          if(rev!==revision)return;
          const answer=await check(exhibit,controller.signal);
          if(rev!==revision)return;
          checks[exhibit.peer]=answer;
          result.querySelector('.graph').update();
          label.textContent=answer+' · issuer unverified';
          label.className=answer.startsWith('Matches')?'match':'warning';
        }catch{label.textContent='Unavailable · local only'}
        finally{b.disabled=false}
      });
    }
  });
  previousRows = currentRows;
}
render();
