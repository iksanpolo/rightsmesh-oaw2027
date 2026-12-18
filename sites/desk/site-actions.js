import { registerLab, run, schema } from "./lab-core.mjs";
import { registerDeskLocalActions } from "./desk-core.mjs";
import { names } from "./lab-model.mjs";

export function registerActions(registry) {
  registerLab(registry);
  registerDeskLocalActions(registry);
  registry.register({
    name: "check_practice_source",
    description: "Ask permission to compare one preset fictional case with one peer simulator. No real records. Returns a comparison only.",
    effect: "read",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["peer", "story"],
      properties: {
        peer: {type: "string", enum: Object.keys(names)},
        story: schema.properties.story,
        fork: schema.properties.fork
      }
    },
    async execute(args) {
      try {
        const {peer, ...selection} = args;
        if (!Object.hasOwn(names,peer) || !selection.story || Object.hasOwn(selection,"stage"))
          return {ok:false, reason:"invalid_simulation_input"};
        const exhibit = run({...selection,stage:5}).evidence.find(item=>item.peer===peer);
        if (!exhibit || typeof window==="undefined" || window.top!==window)
          return {ok:false,reason:"top_level_required"};
        const {check} = await import("./lab-link.mjs");
        const status = await check(exhibit,AbortSignal.timeout(10000));
        return {ok:status.startsWith("Matches peer"),simulation:true,issuerVerified:false,peer,status};
      } catch {return {ok:false,reason:"practice_check_unavailable"}}
    }
  });
}
