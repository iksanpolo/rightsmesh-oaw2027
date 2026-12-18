import {digest} from './lab-core.mjs';
const urls=location.hostname==='127.0.0.1'?{
  northstar:'http://127.0.0.1:8171/',velogrid:'http://127.0.0.1:8172/',statuteclock:'http://127.0.0.1:8173/'
}:{
  northstar:'https://iksanpolo.github.io/rightsmesh-oaw2027/',
  velogrid:'https://velogrid-privacy.vercel.app/',
  statuteclock:'https://statuteclock-peer.vercel.app/'
};
export async function check({peer,input,result},signal){
  const url=new URL('lab-responder.html',urls[peer]);
  if(!confirm('Run this fictional simulation on '+url.href+'?\n'+JSON.stringify(input)+'\nThe site sees your IP address and may receive browser cookies. Desk sends only the sample choices above, never your Vault or chat.'))return 'Declined · local only';
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.title='Practice result from '+peer;
  frame.referrerPolicy='no-referrer';
  const channel=new MessageChannel();
  let timer;
  try{
    const reply=await new Promise(resolve=>{
      timer=setTimeout(()=>resolve(null),7000);
      signal.addEventListener('abort',()=>resolve(null),{once:true});
      channel.port1.onmessage=e=>resolve(e.data);
      frame.onload=()=>frame.contentWindow?.postMessage({type:'rm.practice.v1',input},url.origin,[channel.port2]);
      frame.src=url.href;
      document.body.append(frame);
    });
    if(!reply)return 'Unavailable · local only';
    const expected=await digest({simulation:true,issuerVerified:false,input,result});
    if(reply.sha256!==expected||await digest(reply.record)!==expected)return 'Mismatch · review source';
    return 'Matches peer · SHA-256 '+expected.slice(0,12);
  }catch{return 'Unavailable · local only'}
  finally{clearTimeout(timer);channel.port1.close();frame.remove()}
}
