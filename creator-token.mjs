// Paper-market calculations only. Not a real-money ledger, matcher, or fraud detector.
// Run: node creator-token.mjs
const CONFIG=Object.freeze({
  "supply": 1000000,
  "startPrice": 0.000006,
  "allocations": {
    "market": 400000,
    "rewards": 250000,
    "reserve": 200000,
    "creator": 150000
  },
  "weights": {
    "like": 1,
    "comment": 3,
    "share": 5,
    "watch": 2,
    "follow": 4
  },
  "cohorts": {
    "new": 1.1,
    "old": 1,
    "non": 0.8
  },
  "dailyActorCap": 12,
  "minTrust": 0.6,
  "dailyUp": 0.11332868530700327,
  "dailyDown": -0.05129329438755058,
  "weeklyUp": 0.5007752879124892
});

function scoreEngagement(events, followers) {
  if(!Array.isArray(events)||!Number.isFinite(followers)||followers<0)throw Error("Invalid input");
  // Caller supplies one UTC day's finalized, server-attested, canonical events.
  // Never accept actor, trust, cohort, eligibility or maturity from clients.
  const seen=new Set(), ids=new Set(), actors=new Map();
  for(const e of events){
    if(!e||typeof e.id!=="string"||!e.id||typeof e.actor!=="string"||!e.actor||typeof e.content!=="string"||!e.content||e.eligible!==true||!Object.hasOwn(CONFIG.weights,e.type)||!Object.hasOwn(CONFIG.cohorts,e.cohort)||!Number.isFinite(e.trust)||e.trust<CONFIG.minTrust||e.trust>1)continue;
    const key=JSON.stringify([e.actor,e.type==="follow"?"":e.content,e.type]);
    if(ids.has(e.id)||seen.has(key))continue;
    ids.add(e.id);seen.add(key);
    const a=actors.get(e.actor)||[];a.push({content:e.content,cohort:e.cohort,points:CONFIG.weights[e.type]*CONFIG.cohorts[e.cohort]*e.trust});actors.set(e.actor,a);
  }
  const totals={new:0,old:0,non:0}, attribution=new Map();
  for(const a of actors.values()){
    const sum=a.reduce((s,e)=>s+e.points,0), factor=Math.min(1,CONFIG.dailyActorCap/sum);
    for(const e of a){const p=e.points*factor;totals[e.cohort]+=p;attribution.set(e.content,(attribution.get(e.content)||0)+p);}
  }
  const E=totals.new+totals.old+totals.non;
  const D=E===0?1:.85+.15*Math.min(1,2*Math.min(totals.new,totals.old)/E);
  return {points:E,cohorts:totals,diversity:D,score:E*D/(50+4*Math.sqrt(followers)),attribution:Object.fromEntries(attribution),uniqueActors:actors.size};
}

function nextReference({previous=CONFIG.startPrice,priorSix=[],events=[],followers=0,complete=false,halted=false}={}){
  if(!Number.isFinite(previous)||previous<=0||!Array.isArray(priorSix)||priorSix.length!==6||priorSix.some(x=>!Number.isFinite(x)||x>CONFIG.dailyUp+1e-12||x<CONFIG.dailyDown-1e-12))throw Error("Invalid reference state: six calendar days of actual log returns required; use zero only before inception or for frozen days");
  if(complete!==true||halted)return {price:previous,logReturn:0,status:halted?"halted":"stale"};
  const metrics=scoreEngagement(events,followers);
  const budget=Math.max(0,CONFIG.weeklyUp-priorSix.reduce((s,x)=>s+Math.max(0,x),0));
  const raw=.12*Math.tanh(metrics.score/3)-.005;
  const logReturn=Math.max(CONFIG.dailyDown,Math.min(raw,CONFIG.dailyUp,budget));
  return {price:previous*Math.exp(logReturn),logReturn,status:"calculated",metrics};
}

function quoteTrade({quantity,pricePicopounds}){
  // 1 GBP = 1e12 picopounds. Round aggregate half-up to integer pence.
  if(typeof quantity!=="bigint"||quantity<=0n||quantity>BigInt(CONFIG.supply)||typeof pricePicopounds!=="bigint"||pricePicopounds<=0n)throw Error("Invalid quote");
  const unit=10000000000n;
  const gross=(quantity*pricePicopounds+unit/2n)/unit;
  if(gross<100n)throw Error("Minimum trade £1");
  const fee=(gross*2n+50n)/100n;
  return {buyerDebitPence:gross,sellerCreditPence:gross-fee,platformFeePence:fee,quantity};
}

function creatorSaleAllowance({daysSinceGrant,soldLifetime=0,soldLast30Days=0,availableVestedTokens,halted=false}){
  for(const x of [daysSinceGrant,soldLifetime,soldLast30Days,availableVestedTokens])if(!Number.isSafeInteger(x)||x<0)throw Error("Invalid vesting input");
  if(soldLifetime>CONFIG.allocations.creator||soldLast30Days>soldLifetime)throw Error("Invalid sale history");
  const vested=Math.floor(CONFIG.allocations.creator*Math.max(0,Math.min(1,(daysSinceGrant-180)/540)));
  return {vested,allowed:halted?0:Math.max(0,Math.min(availableVestedTokens,vested-soldLifetime,1500-soldLast30Days))};
}

function selfTest(){
  let n=0;const assert=(b,m)=>{if(!b)throw Error(m);n++};
  assert(Object.values(CONFIG.allocations).reduce((a,b)=>a+b,0)===CONFIG.supply,"supply");
  const event={id:"1",actor:"a",content:"p",type:"like",cohort:"old",trust:1,eligible:true};
  assert(scoreEngagement([event,{...event,id:"2"}],0).points===1,"dedupe");
  assert(scoreEngagement([{...event,trust:.1}],0).points===0,"risk");
  assert(scoreEngagement([{...event,type:"donation"}],0).points===0,"donations");
  assert(Math.abs(scoreEngagement(Array.from({length:100},(_,i)=>({...event,id:String(i),content:String(i),type:"share"})),0).points-12)<1e-10,"actor cap");
  const base={priorSix:[0,0,0,0,0,0],complete:true};
  assert(nextReference(base).price<CONFIG.startPrice,"inactivity");
  assert(nextReference({...base,complete:false}).price===CONFIG.startPrice,"missing data");
  assert(nextReference({...base,halted:true}).price===CONFIG.startPrice,"halt");
  const viral=Array.from({length:10000},(_,i)=>({...event,id:String(i),actor:String(i),type:"share"}));
  const result=nextReference({...base,events:viral});
  assert(result.price<=CONFIG.startPrice*1.12+1e-15,"daily cap");
  let prior=[0,0,0,0,0,0],p=CONFIG.startPrice, returns=[];
  for(let i=0;i<21;i++){const r=nextReference({previous:p,priorSix:prior,events:viral,complete:true});p=r.price;prior=[...prior.slice(1),r.logReturn];returns.push(r.logReturn);}
  for(let i=6;i<returns.length;i++)assert(returns.slice(i-6,i+1).reduce((s,x)=>s+Math.max(x,0),0)<=CONFIG.weeklyUp+1e-10,"rolling cap");
  const q=quoteTrade({quantity:100n,pricePicopounds:1000000000000n});
  assert(q.buyerDebitPence===10000n&&q.sellerCreditPence===9800n&&q.platformFeePence===200n,"fee and conservation");
  assert(creatorSaleAllowance({daysSinceGrant:179,availableVestedTokens:150000}).allowed===0,"lock");
  assert(creatorSaleAllowance({daysSinceGrant:720,soldLifetime:1000,soldLast30Days:1000,availableVestedTokens:149000}).allowed===500,"sale cap");
  assert(creatorSaleAllowance({daysSinceGrant:720,availableVestedTokens:150000,halted:true}).allowed===0,"exit halt");
  return n;
}

export {CONFIG,scoreEngagement,nextReference,quoteTrade,creatorSaleAllowance,selfTest};
console.log('Paper model self-test passed: '+selfTest()+' assertions');
