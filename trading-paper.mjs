// Paper trading only. Equal-size whole-order matching demo; no external money, partial fills, or persistence.
import {quoteTrade,selfTest} from "./creator-token.mjs";
function createPaperMarket({quoteTrade,tokenSupply=100000,creatorOwner="creator",inventoryOwner="public-inventory",executionGuard=null}){
 if(!Number.isSafeInteger(tokenSupply)||tokenSupply<1||tokenSupply>100000||creatorOwner===inventoryOwner)throw Error("Invalid launch");
 const accounts=new Map(),orders=new Map(),fills=[],audit=[],usedOrderIds=new Set();
 let seq=0,halted=false,last=null;
 const fees={operating:0n,stability:0n,fraud:0n};
 const account=id=>{const a=accounts.get(id);if(!a)throw Error("Unknown account");return a};
 function addAccount(id,owner,cashPence=0n){if(!id||!owner||accounts.has(id)||typeof cashPence!=="bigint"||cashPence<0n)throw Error("Invalid paper account");accounts.set(id,{owner,cash:cashPence,tokens:0n,reservedCash:0n,reservedTokens:0n});audit.push({type:"paper-account",id});}
 addAccount("inventory",inventoryOwner);accounts.get("inventory").tokens=BigInt(tokenSupply);
 function cancel(id,actor){const o=orders.get(id);if(!o||o.account!==actor)throw Error("Unknown order");const a=account(actor);if(o.side==="buy")a.reservedCash-=o.reservation;else a.reservedTokens-=o.quantity;orders.delete(id);audit.push({type:"cancel",id});}
 function setHalt(value){halted=value===true;audit.push({type:"halt",halted});}
 function place({id,actor,side,quantity,limitPrice}){
  if(halted)throw Error("Market halted");
  if(typeof id!=="string"||!id||usedOrderIds.has(id)||!["buy","sell"].includes(side)||typeof quantity!=="bigint"||quantity<=0n||quantity>BigInt(tokenSupply)||typeof limitPrice!=="bigint"||limitPrice<=0n)throw Error("Invalid order");
  const a=account(actor);if(a.owner===creatorOwner&&side==="sell")throw Error("Creator sales disabled until approved vesting and risk integration");
  const quote=quoteTrade({quantity,pricePicopounds:limitPrice});
  if(side==="buy"&&a.cash-a.reservedCash<quote.buyerDebitPence)throw Error("Insufficient available cash");
  if(side==="sell"&&a.tokens-a.reservedTokens<quantity)throw Error("Insufficient available tokens");
  // Equal-size, whole-order matching only; no partial fills in this demo.
  const cross=[...orders.values()].filter(o=>o.side!==side&&o.quantity===quantity&&(side==="buy"?o.limitPrice<=limitPrice:o.limitPrice>=limitPrice));
  if(cross.some(o=>account(o.account).owner===a.owner))throw Error("Self-match blocked");
  cross.sort((x,y)=>x.limitPrice===y.limitPrice?x.seq-y.seq:(side==="buy"?x.limitPrice<y.limitPrice?-1:1:x.limitPrice>y.limitPrice?-1:1));
  const maker=cross[0],o={id,account:actor,side,quantity,limitPrice,seq:++seq,reservation:side==="buy"?quote.buyerDebitPence:0n};
  if(!maker){if(side==="buy")a.reservedCash+=o.reservation;else a.reservedTokens+=quantity;orders.set(id,o);usedOrderIds.add(id);audit.push({type:"order",id,side});return {status:"open",id};}
  const buyer=side==="buy"?a:account(maker.account),seller=side==="sell"?a:account(maker.account);
  const q=quoteTrade({quantity,pricePicopounds:maker.limitPrice});
  const guard=executionGuard?executionGuard({price:maker.limitPrice,side,quantity}):null;
  if(guard&&guard.action!=="allow"&&guard.action!=="at-limit"){halted=true;audit.push({type:"guard-halt",id,reason:guard.action});usedOrderIds.add(id);return {status:"halted",guard};}
  const makerAccount=account(maker.account);
  if(buyer.cash<q.buyerDebitPence||seller.tokens<quantity)throw Error("Invariant violation");
  if(maker.side==="buy")makerAccount.reservedCash-=maker.reservation;else makerAccount.reservedTokens-=quantity;
  buyer.cash-=q.buyerDebitPence;seller.cash+=q.sellerCreditPence;seller.tokens-=quantity;buyer.tokens+=quantity;
  fees.operating+=q.operatingPence;fees.stability+=q.stabilityPence;fees.fraud+=q.fraudPence;
  orders.delete(maker.id);usedOrderIds.add(id);
  const fill={id:"fill-"+seq,maker:maker.id,taker:id,quantity,pricePicopounds:maker.limitPrice,buyerOwner:buyer.owner,sellerOwner:seller.owner,aggressor:side,settled:true,verified:true,grossPence:q.grossPence,feePence:q.totalFeePence,gbp:Number(q.grossPence)/100,paper:true};
  fills.push(fill);last=maker.limitPrice;audit.push({type:"fill",id,maker:maker.id});if(guard?.action==="at-limit"){halted=true;audit.push({type:"guard-halt-at-limit",id});}return {status:"filled",fill:{...fill},halted};
 }
 function snapshot(){return {paper:true,halted,lastPricePicopounds:last,accounts:[...accounts].map(([id,a])=>({id,...a})),orders:[...orders.values()].map(o=>({...o})),fills:fills.map(f=>({...f})),fees:{...fees},audit:audit.map(x=>({...x}))};}
 return {addAccount,place,cancel,setHalt,snapshot};
}
function paperTests(quoteTrade){
 let checks=0;const ok=(v,m)=>{if(!v)throw Error(m);checks++};const rejects=(f)=>{try{f();return false}catch{return true}};
 const m=createPaperMarket({quoteTrade});m.addAccount("a","a",10000n);m.addAccount("b","b",10000n);m.addAccount("a2","a",10000n);
 m.place({id:"sell1",actor:"inventory",side:"sell",quantity:10000n,limitPrice:6000000n});ok(m.snapshot().accounts[0].reservedTokens===10000n,"reserve tokens");
 const fill=m.place({id:"buy1",actor:"a",side:"buy",quantity:10000n,limitPrice:7000000n});ok(fill.status==="filled"&&fill.fill.pricePicopounds===6000000n,"maker price");
 ok(m.snapshot().accounts.find(a=>a.id==="a").tokens===10000n,"settlement");
 m.place({id:"ask2",actor:"a",side:"sell",quantity:10000n,limitPrice:100000000n});
 ok(rejects(()=>m.place({id:"self",actor:"a2",side:"buy",quantity:10000n,limitPrice:100000000n})),"related owner");
 m.place({id:"buy2",actor:"b",side:"buy",quantity:10000n,limitPrice:100000000n});
 const snap=m.snapshot();ok(snap.fees.operating+snap.fees.stability+snap.fees.fraud===2n,"fees");ok(snap.accounts.reduce((s,a)=>s+a.cash,0n)+snap.fees.operating+snap.fees.stability+snap.fees.fraud===30000n,"cash conservation");ok(snap.accounts.reduce((s,a)=>s+a.tokens,0n)===100000n,"token conservation");
 m.place({id:"bid3",actor:"a",side:"buy",quantity:10000n,limitPrice:100000000n});ok(m.snapshot().accounts.find(a=>a.id==="a").reservedCash===102n,"cash reservation");
 m.setHalt(true);ok(rejects(()=>m.place({id:"blocked",actor:"b",side:"sell",quantity:10000n,limitPrice:100000000n})),"halt");m.cancel("bid3","a");ok(m.snapshot().accounts.find(a=>a.id==="a").reservedCash===0n,"cancel on halt");
 m.setHalt(false);ok(rejects(()=>m.place({id:"bid3",actor:"a",side:"buy",quantity:10000n,limitPrice:100000000n})),"replay order");
 return checks;
}
export {createPaperMarket,paperTests};
console.log("Calculation assertions:",selfTest());
console.log("Paper market assertions:",paperTests(quoteTrade));
