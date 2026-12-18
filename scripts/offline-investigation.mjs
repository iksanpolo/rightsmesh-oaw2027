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
<style>*{box-sizing:border-box}body{background:#eff4f2;color:#143e43;font:16px/1.5 system-ui;margin:0 auto;max-width:1050px;padding:clamp(10px,3vw,40px)}h1{letter-spacing:-.04em;margin:5px 0}nav{display:flex;flex-wrap:wrap;gap:6px}button{padding:12px;border:1px solid #91aaa8;border-radius:10px;background:white;color:#143e43;font:inherit;cursor:pointer}button[aria-pressed=true]{color:white;background:#09665f}small{font-weight:bold;letter-spacing:.12em}section[hidden]{display:none!important}body{background:#f7f6f0;max-width:1250px;color:#1a342e}h1{font:500 clamp(2.1rem,5vw,3.8rem)/1.06 Georgia,serif;margin:.25em 0}nav{border-bottom:1px solid #aebbb2;gap:0}nav button{border:0;border-radius:0;background:transparent;border-bottom:3px solid transparent}nav button[aria-pressed=true]{color:#075e51;background:transparent;border-bottom-color:currentColor;font-weight:700}small{letter-spacing:0}nav button:focus-visible{outline:2px solid #955011;outline-offset:-3px}@media(max-width:460px){nav{display:grid;grid-template-columns:repeat(2,1fr)}} </style>
<template>${read('kits/investigation/style.css')}</template>
<small>RightsMesh · Offline simulation</small><h1>Privacy investigation studio</h1>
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
