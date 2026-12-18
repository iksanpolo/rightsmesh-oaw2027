import {auditStatutoryExtension} from './statute-clock.mjs';
export const title='Dispute replay';
export const intro='EU access request · sample dates in UTC, no additional holidays. Calendar estimate only, not legal advice.';
export const controls={
  receipt:['Receipt',{early:'2 Nov 2026',later:'16 Nov 2026',missing:'Receipt withdrawn'}],
  claim:['Company target',{jan:'15 Jan 2027',mar:'12 Mar 2027'}],
  notice:['Notice',{none:'No notice found',reason:'20 Nov · reason given',bare:'20 Nov · no reason',late:'21 Dec · reason given'}],
  stage:['Replay step',1,3,3]
};
export function simulate({receipt,claim,notice,stage}){
  const submittedAt={early:'2026-11-02T12:00:00Z',later:'2026-11-16T12:00:00Z'}[receipt];
  const companyClaimedDueDate=claim==='jan'?'2027-01-15':'2027-03-12';
  const {data}=auditStatutoryExtension({jurisdiction:'gdpr_eu',right:'access',submittedAt,companyClaimedDueDate,euHolidayDates:[]});
  const {baseDueDate:base,maxExtendedDueDate:max}=data;
  const rows=[['01 · Request received',submittedAt?.slice(0,10)??'Unconfirmed','Base estimate: '+(base??'unknown')]];
  const gaps=[];
  if(!base) gaps.push('receipt');
  if(stage>=2){
    rows.push(['02 · Company position',companyClaimedDueDate,'Proposed response date. A claim alone does not establish eligibility.']);
    if(max && companyClaimedDueDate>max) gaps.push('date beyond estimated ceiling');
  }
  if(stage===3){
    if(notice==='none')gaps.push('notice');
    if(notice==='bare')gaps.push('reason');
    if(notice==='late'&&base)gaps.push('notice after base estimate');
    rows.push(['03 · Requester review',controls.notice[1][notice],'Estimated ceiling: '+(max??'unknown')+'. Verify delivery and grounds separately.']);
  }
  return {headline:!base?'Cannot verify the clock':stage<3?'Review in progress':gaps.length?'Follow-up needed':'Dates consistent · grounds unverified',
    rows,proposedDate:stage>=2?companyClaimedDueDate:null,ceiling:max,source:data.articleCitation,next:gaps.length?'Check: '+gaps.join(', ')+'.':stage<3?'Advance to see the next exhibit.':'Keep the notice and request supporting evidence before deciding.'};
}
export const tools={replay_case:'Replay the synthetic EU dispute',evaluate_extension:'Check a fictional claim against estimated dates',identify_evidence_gaps:'Identify missing support in the sample dispute'};
