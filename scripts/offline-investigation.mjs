// Package only fictional exercises. No live bridge, account, chat or Vault modules.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const read=file=>readFileSync(file,'utf8');
const data=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const modules={};
for(const [site,name] of Object.entries({desk:'Desk',northstar:'Northstar',velogrid:'VeloGrid',statuteclock:'StatuteClock'})){
  const base='sites/'+site+'/';
  const model=read(base+'lab-model.mjs');
  const dep=model.match(/from '([.][^']+)'/)[1];
  let source;
  if(site==='desk')source=read(base+'lab-examples.mjs');
  else if(site==='statuteclock'){
    source=read(base+'statute-clock.mjs').replace('./uk-bank-holidays.mjs',data(read(base+'uk-bank-holidays.mjs')));
  }else{
    const key=site.toUpperCase()+'_CONFIG';
    const config=(await import('../'+base+dep))[key];
    source='export const '+key+'='+JSON.stringify(config);
  }
  const modelURI=data(model.replace(dep,data(source)));
  const core=data(read(base+'lab-core.mjs').replace('./lab-model.mjs',modelURI));
  const ui=read(base+'lab-ui.mjs').replace('./lab-core.mjs',core).replace('./lab-model.mjs',modelURI)
    .replace('#investigation','#'+site).replace("location.hash==='#investigation'",'true')
    .replace(/const css=add[\s\S]+?import.meta.url\);/,"add(root,'style',document.querySelector('template').innerHTML);");
  modules[site]={name,ui:data(ui)};
}
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>RightsMesh | Practice studio</title>
<style>*{box-sizing:border-box}body{background:#eff4f2;color:#143e43;font:16px/1.5 system-ui;margin:0 auto;max-width:1050px;padding:clamp(10px,3vw,40px)}h1{letter-spacing:-.04em;margin:5px 0}nav{display:flex;flex-wrap:wrap;gap:6px}button{padding:12px;border:1px solid #91aaa8;border-radius:10px;background:white;color:#143e43;font:inherit;cursor:pointer}button[aria-pressed=true]{color:white;background:#09665f}small{font-weight:bold;letter-spacing:.12em}section[hidden]{display:none!important}</style>
<template>${read('kits/investigation/style.css')}</template>
<small>RIGHTSMESH / OFFLINE</small><h1>Practice studio</h1>
<p>Start with The Ghost Account. Advance to Review, change one fact, then explore the three models. All examples stay on this device.</p>
<nav aria-label="Simulators"></nav><main></main><script type="module">
const modules=${JSON.stringify(modules)};
for(const [id,{name,ui}] of Object.entries(modules)){
 const pane=document.createElement('section'), button=document.createElement('button');
 pane.id=id;pane.dataset.offline='true';pane.hidden=id!=='desk';
 button.textContent=name;button.setAttribute('aria-pressed',String(!pane.hidden));
 document.querySelector('nav').append(button);document.querySelector('main').append(pane);
 button.onclick=()=>{
   document.querySelectorAll('section').forEach(p=>p.hidden=p!==pane);
   document.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
 };
 await import(ui);
}
</script></html>`;
writeFileSync(resolve(process.argv[2]||'RightsMesh-Practice.html'),html);
