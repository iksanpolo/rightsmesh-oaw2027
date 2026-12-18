import {controls,simulate,tools} from './lab-model.mjs';
export const schema={type:'object',additionalProperties:false,properties:Object.fromEntries(
  Object.entries(controls).map(([key,[description,values,max]])=>[key,typeof values==='number'?
    {type:'integer',minimum:values,maximum:max,description}:{type:'string',enum:Object.keys(values),description}]))};
export function normalize(args={}){
  if(!args||Array.isArray(args)||typeof args!=='object'||Object.keys(args).some(k=>!Object.hasOwn(controls,k)))throw Error('Unexpected field');
  const result={};
  for(const [k,[,options,max,initial]] of Object.entries(controls)){
    const value=Object.hasOwn(args,k)?args[k]:initial??Object.keys(options)[0];
    if(typeof options==='number'? !Number.isInteger(value)||value<options||value>max:
      typeof value!=='string'||!Object.hasOwn(options,value))throw Error('Invalid selection');
    result[k]=value;
  }
  return result;
}
export function run(args){return simulate(normalize(args))}
export async function digest(record){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(record)));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function receipt(args){
  const input=normalize(args);
  const record={simulation:true,issuerVerified:false,input,result:simulate(input)};
  return {record,sha256:await digest(record)};
}
export function registerLab(registry){
  for(const [name,description] of Object.entries(tools))registry.register({
    name,description:description+'. Fictional practice only. No account access or real changes.',effect:'read',inputSchema:schema,
    async execute(args){
      try{
        if(name==="simulate_alternative")args={...args,fork:"alternate"};
        const result=run(args);
        const data=name.startsWith('issue_')||name==='generate_report'?await receipt(args):
          name==='inspect_retention'||name==='trace_data_flow'?result.rows:
          name==='identify_evidence_gaps'?result.next:
          name==='compare_evidence'?result.rows:result;
        return {ok:true,simulation:true,data};
      }catch{return {ok:false,reason:'invalid_simulation_input'}}
    }
  });
}
