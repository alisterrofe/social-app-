// MASTER v1.0 paper-only pure calculations. No payments, custody, or production ledger.
const M={"supply":1000000,"allocations":{"public":550000,"followers":150000,"creator":100000,"stability":100000,"growth":50000,"emergency":50000},"initialPublic":100000,"targetPence":10000,"basePicopounds":1000000000n,"day":86400000,"weights":{"view":0.05,"like":0.2,"save":0.45,"comment":0.6,"share":0.8,"retention":1},"tradeFeeBps":200,"commercialBps":2000};
function number(x,lo=0,hi=Infinity){if(!Number.isFinite(x)||x<lo||x>hi)throw Error("Invalid numeric input");return x}

function cents(x){if(typeof x!=="bigint"||x<0n)throw Error("Nonnegative integer pence required");return x}

function bound(x,a=0,b=1){return Math.max(a,Math.min(b,x))}

function grossTarget({percentageCost,reservePence=0n,fixedCostsPence=0n}){number(percentageCost,0,.999999);cents(reservePence);cents(fixedCostsPence);return BigInt(Math.ceil(Number(10000n+reservePence+fixedCostsPence)/(1-percentageCost)))}

function funding(records,{reservePence=0n,now,activationAt=null,cancelled=false}={}){
 cents(reservePence);number(now);if(activationAt!==null)number(activationAt,0,now);
 const seen=new Set(),owners=new Map();let net=0n,gross=0n,deductions=0n,excess=0n,firstReached=null;
 for(const r of [...records].sort((a,b)=>a.clearedAt-b.clearedAt||String(a.id).localeCompare(String(b.id)))){
  if(!r.id||!r.owner||seen.has(r.id)||r.verified!==true||r.settled!==true||r.related||r.creatorFunded||r.suspect||r.reversed||r.refunded)continue;
  number(r.clearedAt,0,now);const g=cents(r.grossPence),fee=cents(r.providerPence||0n);if(fee>g)throw Error("Fee exceeds gross");seen.add(r.id);
  const usable=g-fee,remaining=10000n+reservePence-net,accepted=remaining>0n?(usable<remaining?usable:remaining):0n;
  gross+=g;deductions+=fee;net+=accepted;excess+=usable-accepted;owners.set(r.owner,(owners.get(r.owner)||0n)+accepted);
  if(firstReached===null&&net>=10000n+reservePence)firstReached=r.clearedAt;
 }
 const liquidity=net>reservePence?net-reservePence:0n,ready=liquidity>=10000n;
 // Allocate rewards on the usable £100 only, not provider costs or reserve. Pro rata in whole tokens.
 const entries=[...owners].filter(([,p])=>p>0n).map(([owner,p])=>({owner,netPence:p,allocation:net?Number(p*200n/net):0,rem:net?p*200n%net:0n}));
 const target=ready?200:Number(liquidity*2n/100n);
 for(const e of entries){e.allocation=net?Number(e.netPence*BigInt(target)/net):0;e.rem=net?e.netPence*BigInt(target)%net:0n}
 entries.sort((a,b)=>a.rem>b.rem?-1:a.rem<b.rem?1:a.owner.localeCompare(b.owner));
 let left=target-entries.reduce((s,e)=>s+e.allocation,0);for(let i=0;i<left;i++)entries[i].allocation++;
 const timestamp=activationAt??firstReached;
 return {grossPence:gross,providerPence:deductions,reservePence,netLiquidityPence:liquidity,excessNetPence:excess,remainingPence:10000n-liquidity,ready:ready&&!cancelled,activationAt:cancelled?null:timestamp,endsAt:cancelled||timestamp===null?null:timestamp+30*M.day,status:cancelled?"cancelled-refund-review":activationAt!==null&&!ready?"funding-deficit-review":ready?(now<timestamp+30*M.day?"premarket":"launch-review"):"funding",allocations:entries.map(({owner,netPence,allocation})=>({owner,netPence,tokens:cancelled?0:allocation})),reservedTokens:cancelled?0:target,creatorRemaining:100000-(cancelled?0:target)};
}

function rewardUnlocked(tokens,daysSinceLaunch){if(!Number.isSafeInteger(tokens)||tokens<0||tokens>200)throw Error("Invalid reward");number(daysSinceLaunch,-Infinity);if(daysSinceLaunch<0)return 0;return Math.floor(tokens*Math.min(4,1+Math.floor(daysSinceLaunch/30))/4)}

function marketLifecycle({now,activationAt,marketOpenedAt=null,approved=false,deficit=false,cancelled=false}){number(now);if(cancelled)return "cancelled";if(deficit)return "review";if(activationAt===null)return "funding";number(activationAt,0,now);if(marketOpenedAt!==null){number(marketOpenedAt,activationAt+30*M.day,now);return "continuous-trading"}if(now<activationAt+30*M.day)return "premarket";return approved?"eligible-to-open":"launch-review"}

function engagementIndex({events,activationAt,now,fraudRisk=0,initialFollowers=0,verifiedNewFollowers=0}){
 number(activationAt);number(now,activationAt);number(fraudRisk,0,1);number(initialFollowers);number(verifiedNewFollowers);
 const end=activationAt+30*M.day,cutoff=Math.min(end,now),seen=new Set(),unique=new Set(),actors=new Map(),days=Array(30).fill(0),actorDays=new Map();
 let excluded=0,old=0,fresh=0,totalTrustedActions=0;
 for(const e of [...events].sort((a,b)=>a.at-b.at||String(a.id).localeCompare(String(b.id)))){
  if(!e.id||!e.actor||!e.content||!Number.isFinite(e.at)||e.at<activationAt||e.at>=cutoff||e.verified!==true||e.related||e.suspect||!Object.hasOwn(M.weights,e.type)||!Number.isFinite(e.trust)||e.trust<=0||e.trust>1||seen.has(e.id)){excluded++;continue}
  // Only events AND canonical published content created inside premarket qualify.
  if(!Number.isFinite(e.publishedAt)||e.publishedAt<activationAt||e.publishedAt>e.at){excluded++;continue}
  const key=JSON.stringify([e.actor,e.content,e.type]);if(unique.has(key)){excluded++;continue}
  seen.add(e.id);unique.add(key);const list=actors.get(e.actor)||[];const day=Math.floor((e.at-activationAt)/M.day);
  list.push({day,weight:M.weights[e.type]*e.trust,trust:e.trust,cohort:e.cohort});actors.set(e.actor,list);
 }
 let weighted=0,returning=0;
 for(const [id,list] of actors){const factor=1/Math.sqrt(list.length);const d=new Set();for(const e of list){const w=e.weight*factor;weighted+=w;days[e.day]+=w;d.add(e.day);totalTrustedActions+=e.trust;if(e.cohort==="old")old+=w;if(e.cohort==="new")fresh+=w;}if(d.size>1)returning++;}
 const users=actors.size,Q=1-Math.exp(-weighted/Math.max(10,10+Math.sqrt(initialFollowers))),B=old+fresh?2*Math.min(old,fresh)/(old+fresh):0,D=users?bound(users/Math.max(1,totalTrustedActions)):0,R=users?returning/users:0,G=bound(verifiedNewFollowers/Math.max(20,initialFollowers));
 const EQI=users? .35*Q+.15*B+.20*D+.20*R+.10*G:0;
 const elapsed=Math.min(30,Math.max(1,Math.ceil((cutoff-activationAt)/M.day))),observed=days.slice(0,elapsed),mean=observed.reduce((s,x)=>s+x,0)/elapsed,sd=Math.sqrt(observed.reduce((s,x)=>s+(x-mean)**2,0)/elapsed);
 const consistency=mean>0?1-Math.min(sd/(mean+1e-9),1):0,safe=bound(EQI*consistency*(1-fraudRisk)),reference=.001*(1+.5*safe);
 return {Q,B,D,R,G,EQI,consistency,safe,reference,pricePicopounds:BigInt(Math.floor(reference*1e12)),excluded,uniqueUsers:users,complete:now>=end,daily:days};
}

function commercialSplit(gross){cents(gross);const platform=(gross*20n+50n)/100n;return {platformPence:platform,creatorPence:gross-platform}}

function tradeFee(notional){cents(notional);return (notional*2n+50n)/100n}

function poolQuote({cashPence,tokens,side,quantity,maxSlippage=.10}){
 cents(cashPence);if(cashPence===0n||typeof tokens!=="bigint"||tokens<=0n||typeof quantity!=="bigint"||quantity<=0n||!["buy","sell"].includes(side))throw Error("Invalid pool");number(maxSlippage,0,.10);
 if(side==="buy"&&quantity>=tokens)return {status:"insufficient-tokens"};
 // Constant-product integer conservative rounding: buys round cash up, sells round out down.
 const k=cashPence*tokens,newTokens=side==="buy"?tokens-quantity:tokens+quantity,newCash=(k+newTokens-1n)/newTokens;
 const notional=side==="buy"?newCash-cashPence:cashPence-newCash;if(notional<1n)return {status:"below-minimum"};
 const spot=Number(cashPence)/Number(tokens),execution=Number(notional)/Number(quantity),after=Number(newCash)/Number(newTokens),slippage=Math.abs(execution/spot-1),movement=Math.abs(after/spot-1);
 if(slippage>maxSlippage+1e-12||movement>.02+1e-12)return {status:"limit-exceeded",slippage,movement};
 const fee=tradeFee(notional);return {status:"quoted",notionalPence:notional,feePence:fee,buyerDebitPence:side==="buy"?notional+fee:0n,sellerCreditPence:side==="sell"?notional-fee:0n,newCashPence:newCash,newTokens,slippage,movement};
}

function creatorVesting(month,earlyApproved=false,rewards=200){number(month);if(!Number.isSafeInteger(rewards)||rewards<0||rewards>200)throw Error("Invalid reward quantity");const pct=month<12?(earlyApproved?.1:0):month<18?.25:month<24?.5:month<36?.75:1;return Math.max(0,Math.floor(100000*pct)-rewards)}

function saleAllowance({unlockedRemaining,rollingStartUnlocked,sold30d=0,depthTokens,approved=true}){for(const v of [unlockedRemaining,rollingStartUnlocked,sold30d,depthTokens])number(v);return approved?Math.max(0,Math.floor(Math.min(unlockedRemaining,.05*rollingStartUnlocked-sold30d,depthTokens))):0}

function lsr(cashPence,sellPence){cents(cashPence);cents(sellPence);const ratio=Number(cashPence)/Number(sellPence>100n?sellPence:100n);return {ratio,status:ratio>=1.5?"healthy":ratio>=1?"caution":ratio>=.5?"restricted":"pause-review"}}

function movementGuard({last,hourOpen,dayOpen,proposed,liquiditySafe=true,integrityClear=true,dataReady=true,repeated=false}){for(const x of [last,hourOpen,dayOpen,proposed])number(x,Number.MIN_VALUE);if(!integrityClear||!dataReady||!liquiditySafe)return {action:"manual-review"};const tx=Math.abs(proposed/last-1),hour=Math.abs(proposed/hourOpen-1),day=Math.abs(proposed/dayOpen-1);return tx>.02+1e-12||hour>.10+1e-12||day>.20+1e-12?{action:"pause",minutes:repeated?60:15}:{action:"allow"}}

function withdrawalAvailable({cleared,reserved=0n,disputed=0n,fee=0n,verified=false,hold=false}){for(const x of [cleared,reserved,disputed,fee])cents(x);const value=cleared-reserved-disputed-fee;return verified&&!hold&&value>=1000n?value:0n}

function closureAllocation(cashPence,holdings){cents(cashPence);const owners=new Set();for(const h of holdings){if(!h.owner||owners.has(h.owner)||typeof h.tokens!=="bigint"||h.tokens<0n)throw Error("Invalid closure holdings");owners.add(h.owner)}const total=holdings.reduce((s,h)=>s+h.tokens,0n);if(total===0n)return {payments:[],unallocatedPence:cashPence};const a=holdings.map(h=>({owner:h.owner,pence:cashPence*h.tokens/total,rem:cashPence*h.tokens%total}));let left=cashPence-a.reduce((s,h)=>s+h.pence,0n);a.sort((a,b)=>a.rem>b.rem?-1:a.rem<b.rem?1:a.owner.localeCompare(b.owner));for(let i=0;left>0n;i++,left--)a[i].pence++;return {payments:a.map(({owner,pence})=>({owner,pence})),unallocatedPence:0n}}

function testsMaster(){let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++};const day=M.day;
ok(Object.values(M.allocations).reduce((a,b)=>a+b,0)===M.supply,"supply");const r=(id,p,t)=>({id,owner:id,grossPence:p,clearedAt:t,verified:true,settled:true});
let f=funding([r("a",7200n,day)],{now:day});ok(f.netLiquidityPence===7200n&&f.reservedTokens===144&&f.status==="funding","progress");
f=funding([r("a",7200n,day),r("b",2800n,2*day)],{now:2*day});ok(f.ready&&f.activationAt===2*day&&f.endsAt===32*day&&f.creatorRemaining===99800,"activation");
ok(f.allocations.reduce((s,x)=>s+x.tokens,0)===200,"reward total");ok(funding([r("a",10000n,day)],{now:day,reservePence:100n}).ready===false,"reserve");ok(funding([r("a",10000n,day)],{now:day,activationAt:day,reservePence:100n}).status==="funding-deficit-review","deficit");
ok(rewardUnlocked(2,0)===0&&rewardUnlocked(2,30)===1&&rewardUnlocked(2,90)===2,"tranches");ok(marketLifecycle({now:32*day,activationAt:2*day})==="launch-review","duration");
let e=engagementIndex({events:[],activationAt:day,now:31*day});ok(e.reference===.001&&e.complete,"zero engagement");
const event={id:"e",actor:"u",content:"p",at:day+1000,publishedAt:day,verified:true,type:"like",trust:1,cohort:"new"};e=engagementIndex({events:[event,{...event,id:"x",publishedAt:day-1}],activationAt:day,now:day+2000});ok(e.uniqueUsers===1&&e.excluded===1&&e.reference>=.001&&e.reference<=.0015,"window");
ok(commercialSplit(10000n).creatorPence===8000n,"commercial");ok(tradeFee(10000n)===200n,"fee");
let q=poolQuote({cashPence:10000n,tokens:100000n,side:"buy",quantity:500n});ok(q.status==="quoted"&&q.newCashPence*q.newTokens>=1000000000n,"pool conservation");ok(poolQuote({cashPence:10000n,tokens:100000n,side:"buy",quantity:50000n}).status==="limit-exceeded","pool cap");
ok(creatorVesting(0)===0&&creatorVesting(12)===24800&&creatorVesting(36)===99800,"vesting");
ok(movementGuard({last:1,hourOpen:1,dayOpen:1,proposed:1.03}).action==="pause","transaction cap");ok(withdrawalAvailable({cleared:1000n,verified:true})===1000n,"withdraw");ok(withdrawalAvailable({cleared:999n,verified:true})===0n,"minimum");
const c=closureAllocation(101n,[{owner:"a",tokens:1n},{owner:"b",tokens:2n}]);ok(c.payments.reduce((s,x)=>s+x.pence,0n)===101n,"closure");
return n;}
export {M,number,cents,bound,grossTarget,funding,rewardUnlocked,marketLifecycle,engagementIndex,commercialSplit,tradeFee,poolQuote,creatorVesting,saleAllowance,lsr,movementGuard,withdrawalAvailable,closureAllocation,testsMaster};
