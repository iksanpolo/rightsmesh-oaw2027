import {receipt} from './lab-core.mjs';
const desk=location.hostname==='127.0.0.1'?'http://127.0.0.1:8170':'https://rightsmesh-desk.vercel.app';
window.addEventListener('message',async e=>{
  if(parent===window||e.source!==parent||e.origin!==desk||e.data?.type!=='rm.practice.v1'||!e.ports[0])return;
  try{e.ports[0].postMessage(await receipt(e.data.input))}
  catch{e.ports[0].postMessage(null)}
});
