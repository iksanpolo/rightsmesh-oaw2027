import {examples} from './lab-examples.mjs';
export const title='Privacy investigation';
export const intro='One fictional account, three sources. Replay the evidence, then change one fact.';
export const cases={
 ghost:['The Ghost Account','A user says they closed a workspace. Is everything gone?','Account was only paused','The profile clock depends on closure. Security logs and backups need separate evidence.','Request a category-by-category erasure record.'],
 tracker:['The Invisible Tracker','An ad appeared after consent withdrawal. Does that prove profiling?','Profiling stayed on','An ad can be contextual. Check which optional flows were enabled.','Ask for dated processing logs, not a screenshot of an ad.'],
 silent:['The Silent Company','A company claims extra time. Was a notice supplied?','A reasoned notice arrives','A proposed date and a delivered notice are separate exhibits.','Request the delivery record and reason for the extension.'],
 promise:['The Broken Promise','A cloud company targets 14 days. The proposed response is much later.','Target moves to March','A service promise and the statutory estimate use different clocks.','Compare the target with the original receipt and extension notice.'],
 missing:['The Missing Receipt','The requester saved a copy of an acknowledgment. Can the date be trusted?','Original receipt recovered','A repeated claim is not an independent receipt.','Recover the original acknowledgment before relying on dates.']
};
export const controls={story:['Case',Object.fromEntries(Object.entries(cases).map(([k,v])=>[k,v[0]]))],
 fork:['Evidence branch',{original:'Original',alternate:'Change one fact'}],stage:['Exhibit',1,5,1]};
export const names={northstar:'Northstar Cloud',velogrid:'VeloGrid AdTech',statuteclock:'StatuteClock'};
export function exhibits({story,fork,stage}){
  const sample=examples[story][fork];
  return Object.keys(names).slice(0,stage-1).map(peer=>({peer,...sample[peer]}));
}
export function simulate(args){
  const {story,fork,stage}=args;
  const [name,question,change,lesson,next]=cases[story];
  const rows=[['01 · Requester',question,'Fictional statement · unverified']];
  const visible=exhibits(args);
  const verified='2026-11-02';
  const serviceDate=visible.length?new Date(Date.parse(verified)+visible[0].result.servicePromiseDays*86400000).toISOString().slice(0,10):null;
  const clock=visible[2]?.result;
  const beyondService=serviceDate && clock?.proposedDate>serviceDate;
  const beyondCeiling=clock?.ceiling && clock.proposedDate>clock.ceiling;
  for(const {peer,result} of visible){
    if(story==='promise'&&peer==='northstar'){
      rows.push(['02 · Northstar Cloud','Service target: '+serviceDate,'Verified '+verified+' · '+result.servicePromiseDays+' calendar days. This is a company target only.']);
      continue;
    }
    const item=peer==='statuteclock'?('Proposed: '+result.proposedDate+' · '+result.next):peer==='velogrid'?result.rows[1][2]:result.rows[0][2];
    rows.push(['0'+(rows.length+1)+' · '+names[peer],result.headline,item]);
  }
  const changed=fork==='alternate';
  const finding={
    ghost:changed?'Closure not established':'Erasure unproven',
    tracker:changed?'Profiling still enabled':'Ad alone is inconclusive',
    silent:changed?'Check grounds and delivery':'Notice missing',
    promise:beyondCeiling?'Beyond calendar ceiling':beyondService?'Proposed date exceeds service target':'Check target dates',
    missing:changed?'Base date available':'Clock unverified'
  }[story];
  if(stage===5)rows.push(['05 · Desk review',finding,lesson]);
  return {headline:rows.at(-1)[1],rows,source:name+' · '+(changed?change:'Original'),
    next:stage<5?'Next: '+['','inspect the cloud profile','trace optional uses','check the response clock','review the evidence'][stage]:
    (changed?{ghost:'Confirm closure before starting the deletion clock.',tracker:'Check the scope of the saved choice.',silent:'Check whether the reason is supported.',promise:'Request a corrected response date.',missing:'Compare the recovered date with the company target.'}[story]:next),
    evidence:visible,simulation:true,issuerVerified:false};
}
export const tools={investigate_case:'Review the current fictional case step',compare_evidence:'Compare source positions at the selected exhibit',simulate_alternative:'Replay with one fact changed',generate_report:'Return a hashed practice report'};
