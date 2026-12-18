import {VELOGRID_CONFIG as policy} from './velogrid-peer.mjs';
export const title='Consent impact simulator';
export const intro='Compare an all-on baseline with your choices. The cyclist profile is fictional.';
const toggle={off:'Off',on:'On'};
export const controls={analytics:['Analytics',toggle],profile:['Build an audience',toggle],share:['Partner sharing',toggle],ads:['Personalized ads',toggle]};
export function simulate(a){
  const profile=a.profile==='on',ads=profile&&a.ads==='on',share=profile&&a.share==='on';
  const flow=(label,on,note)=>[label,'On → '+(on?'On':'Off'),note];
  const rows=[flow('Visit → analytics',a.analytics==='on','Simulated measurement only.'),
    flow('Clicks → audience',profile,profile?'Sample clicks: bike gear + route maps. Inferred interest: cycling.':'No new cycling interest inferred.'),
    flow('Audience → partners',share,'Sharing an audience requires profiling in this demo.'),
    flow('Audience → ads',ads,ads?'Personalized cycling ad.':'Contextual ad only.'),
    flow('Choice → consent log',true,'The preference is recorded in the model even when all optional uses stop.'),
    flow('Visit → fraud checks',true,'Essential security remains active.')];
  for(const [i,rule] of policy.retentionSchedules.entries()) rows.push([policy.dataCategories[i].label,rule.retentionPeriod,rule.startsWhen??'No start event published.']);
  return {headline:[a.analytics==='on',profile,share,ads].filter(Boolean).length+' of 4 optional flows active',
    rows,source:policy.policyVersion,next:'Check for new activity after withdrawal. Existing records may outlast a change of preference.'};
}
export const tools={simulate_consent:'Compare optional uses with accept all',trace_data_flow:'Trace synthetic clicks to profiling and sharing',issue_consent_receipt:'Return a hashed simulation receipt without changing real consent'};
