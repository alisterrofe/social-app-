// Paper-only adapter. Trusted market context is supplied by a server/test harness.
import {createPaperMarket} from "./trading-paper.mjs";
import {quoteTradeV3,marketGuard,reopenMarket,testV3} from "./market-policy-v3.mjs";

export function createTradingV3({context, ...options}){
 if(typeof context!=="function")throw Error("Trusted market context required");
 const market=createPaperMarket({...options,quoteTrade:quoteTradeV3,executionGuard:({price})=>marketGuard({...context(),proposedPrice:price})});
 // Do not expose unrestricted setHalt to users. Reopening is an independent review operation.
 return {addAccount:market.addAccount,place:market.place,cancel:market.cancel,snapshot:market.snapshot,
   halt:()=>market.setHalt(true),
   reopen:review=>{const state=market.snapshot();if(!state.halted)throw Error("Not halted");const decision=reopenMarket(review);if(decision.action==="reopen"||decision.action==="reopen-reanchored")market.setHalt(false);return decision;}};
}

export function integrationTests(){
 let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++};
 const ctx=()=>({now:100000000,dayOpen:1000000000n,rolling24hOpen:1000000000n,incidents:[]});
 const m=createTradingV3({context:ctx});m.addAccount("buyer","owner-b",100000n);
 m.place({id:"a",actor:"inventory",side:"sell",quantity:10000n,limitPrice:899000000n});
 const blocked=m.place({id:"b",actor:"buyer",side:"buy",quantity:10000n,limitPrice:899000000n});
 ok(blocked.status==="halted"&&m.snapshot().fills.length===0,"block beyond 10%");ok(m.snapshot().halted,"halt");
 m.cancel("a","inventory");ok(m.snapshot().accounts[0].reservedTokens===0n,"release on cancellation");
 const early=m.reopen({now:100000001,haltedAt:100000000,dayOpen:1000000000n,rolling24hOpen:1000000000n,auctionPrice:900000000n,investigationClear:true,independentAuction:true,adequateDepth:true,approved:true});
 ok(early.action==="cooling"&&m.snapshot().halted,"cooling");
 return n;
}
console.log("V3 policy assertions:",testV3());
console.log("V3 integration assertions:",integrationTests());
