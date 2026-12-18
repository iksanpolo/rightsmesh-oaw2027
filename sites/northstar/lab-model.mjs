import {NORTHSTAR_CONFIG as policy} from './northstar-peer.mjs';
export const title='Data lifecycle explorer';
export const intro='A closed account can leave records behind. Follow one fictional workspace.';
export const controls={
  action:['Account event',{close:'Close account',pause:'Deactivate only',withdraw:'Withdraw consent only'}],
  day:['Days since event',0,180,45],
  resolved:['Support ticket',{yes:'Resolved on day 0',no:'Still open'}]
};
export function simulate({day,action,resolved}){
  const rows=policy.retentionSchedules.map((rule,i)=>{
    const days=Number(rule.retentionPeriod.match(/\d+/)[0]);
    const started=[action==='close',true,resolved==='yes'][i];
    const state=!started?'Clock not started':day<days?'Within window · '+(days-day)+(days-day===1?' day left':' days left'):'Window reached · check deletion';
    return [policy.dataCategories[i].label,state,rule.retentionPeriod+' · '+(i===1?'Assume a single log event on day 0.':rule.startsWhen)];
  });
  rows.push(['Backup copies','Unknown','No separate backup schedule published.']);
  return {headline:rows[0][1],rows,source:policy.policyVersion,servicePromiseDays:policy.servicePromiseDays,
    next:'Ask for a deletion record covering each category. A date alone cannot prove erasure.'};
}
export const tools={simulate_deletion:'Compare profile, log and ticket windows',inspect_retention:'Inspect category schedules and remaining days',issue_deletion_receipt:'Return a hashed simulation receipt, never proof of erasure'};
