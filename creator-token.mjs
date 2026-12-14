// v2 paper-only pure calculation engine. Trusted server data and durable state required.
const CONFIG={
  "supply": 1000000,
  "startPrice": 0.000006,
  "launch": 100000,
  "allocations": {
    "public": 550000,
    "rewards": 150000,
    "creator": 100000,
    "stability": 100000,
    "growth": 50000,
    "emergency": 50000
  },
  "weights": {
    "view": 0.05,
    "like": 1,
    "save": 2,
    "comment": 3,
    "profile": 3,
    "internalShare": 4,
    "externalShare": 5,
    "follow": 6,
    "repeat": 1.5
  },
  "relationship": {
    "self": 0,
    "controlled": 0,
    "new24h": 0.25,
    "new7d": 0.75,
    "established": 1,
    "returning": 1.1,
    "discovery": 1.15,
    "shareThenFollow": 1.25
  },
  "limits": {
    "view": 5,
    "like": 5,
    "save": 5,
    "comment": 5,
    "profile": 3,
    "share": 3,
    "follow": 1,
    "repeat": 2
  },
  "windows": [
    [
      3600000,
      0.03
    ],
    [
      86400000,
      0.12
    ],
    [
      604800000,
      0.35
    ],
    [
      2592000000,
      1
    ]
  ],
  "day": 86400000
};

function clamp(x,a,b){return Math.min(b,Math.max(a,x))}

function finite(x,name="value",min=0,max=Infinity){if(!Number.isFinite(x)||x<min||x>max)throw Error("Invalid "+name);return x}

function integer(x,name="quantity"){if(!Number.isSafeInteger(x)||x<0)throw Error("Invalid "+name);return x}

function ratio(n,d){finite(n);finite(d);if(n>d)throw Error("Numerator exceeds denominator");return d?n/d:0}

function fraudScore(signals){if(!Array.isArray(signals)||!signals.length)throw Error("Missing signals");let w=0,s=0;for(const x of signals){w+=finite(x.weight,"weight",0,1);s+=x.weight*finite(x.confidence,"confidence",0,1)}if(Math.abs(w-1)>1e-9)throw Error("Weights must sum to one");return clamp(s,0,1)}

function fraudTreatment(f){finite(f,"fraud",0,1);return f<=.2?"normal":f<=.4?"reduced":f<=.6?"review":f<=.8?"excluded":"restrict-review"}

function ageFactor(hours){finite(hours);return hours<24?.10:hours<192?.35:hours<744?.65:1}

function confirmationMs(type){return (type==="like"?15:type==="follow"?1440:30)*60000}

function scoreEvents(events,{now,dayStart,followers}){
  // One creator, one UTC event day, recomputed from complete server-validated event snapshot.
  // Persist canonical identity, lifetime follow/dedupe and finalized risk decisions externally.
  finite(now);finite(dayStart);if(dayStart%CONFIG.day!==0)throw Error("UTC day required");integer(followers);
  const sorted=[...events].sort((a,b)=>a.at-b.at||String(a.id).localeCompare(String(b.id)));
  const seen=new Set(),keys=new Set(),counts=new Map(),actors=new Map(),posts=new Map();
  let excluded=0;
  for(const e of sorted){
    if(!e||!e.id||!e.actor||!e.post||!Object.hasOwn(CONFIG.weights,e.type)||!Object.hasOwn(CONFIG.relationship,e.relationship)||e.eligible!==true||!Number.isFinite(e.at)||e.at<dayStart||e.at>=dayStart+CONFIG.day||now-e.at<confirmationMs(e.type)||!Number.isFinite(e.publishedAt)||e.publishedAt>e.at||!Number.isFinite(e.fraud)||e.fraud<0||e.fraud>.4||e.related===true){excluded++;continue}
    if(e.type==="follow"&&e.firstQualifiedFollow!==true){excluded++;continue}
    const kind=e.type.endsWith("Share")?"share":e.type;
    const key=JSON.stringify([e.actor,e.type==="follow"?"":e.post,kind,e.type==="repeat"?e.session||"": ""]);
    const counter=JSON.stringify([e.actor,kind]);const count=counts.get(counter)||0;
    if(seen.has(e.id)||keys.has(key)||count>=CONFIG.limits[kind]){excluded++;continue}
    const q=clamp(finite(e.trust,"trust",0,1.2)*ageFactor(e.accountAgeHours)*finite(e.uniqueness,"uniqueness",0,1)*finite(e.authenticity,"authenticity",0,1),0,1.2);
    const p=CONFIG.weights[e.type]*q*CONFIG.relationship[e.relationship]*(.35+.65*Math.exp(-(e.at-e.publishedAt)/3600000/72))*(e.type==="comment"?finite(e.commentQuality,"comment",.1,1):1)*(e.fraud>.2?.5:1);
    if(p<=0){excluded++;continue}
    seen.add(e.id);keys.add(key);counts.set(counter,count+1);
    const list=actors.get(e.actor)||[];list.push({post:e.post,points:p});actors.set(e.actor,list);
  }
  for(const [actor,list] of actors){
    const scale=Math.min(1,12/list.reduce((s,e)=>s+e.points,0));
    for(const e of list){const a=posts.get(e.post)||{raw:0,actors:new Set(),interactions:0};a.raw+=e.points*scale;a.actors.add(actor);a.interactions++;posts.set(e.post,a)}
  }
  return {excluded,posts:Object.fromEntries([...posts].map(([id,p])=>[id,{raw:p.raw,uniqueUsers:p.actors.size,interactions:p.interactions,normalized:p.raw/(100+followers**.75)}]))};
}

function postScore(p,a,creatorTrust=1){
  finite(creatorTrust,"creator trust",0,1);finite(p.normalized);integer(p.uniqueUsers);integer(p.interactions);
  if(p.uniqueUsers>p.interactions)throw Error("Invalid distribution");
  if(!p.interactions||!p.uniqueUsers||p.normalized===0)return {score:0,virality:0,uplift:0,entitlementLog:0,viral:false};
  const distribution=clamp(p.uniqueUsers/p.interactions,.2,1);
  const old=ratio(a.oldEngaged,a.oldReached),fresh=ratio(a.newEngaged,a.newReached),discovery=ratio(a.nonEngaged,a.nonReached),conversion=ratio(a.newFollows,a.nonViewers),share=ratio(a.sharers,a.viewers);
  const growth=clamp((finite(a.viewers)-finite(a.priorViewers))/Math.max(a.priorViewers,1),0,1);
  const clusters=a.clusterShares;
  if(!Array.isArray(clusters)||!clusters.length||Math.abs(clusters.reduce((s,x)=>s+finite(x,"cluster share",0,1),0)-1)>1e-8)throw Error("Cluster shares must sum to 1");
  const diversity=1-clusters.reduce((s,x)=>s+x*x,0),v=.35*share+.25*discovery+.2*conversion+.1*growth+.1*diversity;
  const base=100*(-Math.expm1(-p.normalized/5))*distribution;
  const score=clamp(.4*base+25*v+15*old+10*fresh+10*conversion,0,100);
  const viral=v>=.8&&finite(a.passRate,"pass rate",0,1)>=.65&&distribution>=.4&&a.nonReached>=2*Math.max(finite(a.baselineNonReach),1)&&integer(a.activeHours)>=2&&Math.max(...clusters)<=.15&&p.uniqueUsers>=100;
  const uplift=clamp(creatorTrust*(.025*(score/100)**2+(viral?.025*clamp((v-.8)/.2,0,1):0)),0,.05);
  return {score,virality:v,distribution,viral,uplift,entitlementLog:Math.log1p(uplift)};
}

function newEntitlement({post,scoreLog,creditedHighWater=0,now,inactiveDays=0}){
  finite(scoreLog,"score log",0,Math.log(1.05));finite(creditedHighWater,"high water",0,Math.log(1.05));finite(now);finite(inactiveDays);
  const adjusted=scoreLog*(inactiveDays>=15&&inactiveDays<=30?.9:1);
  const amount=Math.max(0,adjusted-creditedHighWater);
  return {highWater:Math.max(adjusted,creditedHighWater),entry:amount>0?{id:post+"@"+now,post,createdAt:now,original:amount,remaining:amount,releases:[]}:null};
}

function qualifiedFlow(fills){
  const ids=new Set();let signed=0,volume=0;
  for(const f of fills){
    if(!f.id||ids.has(f.id)||f.settled!==true||f.verified!==true||f.reversed||f.suspect||f.related||f.creatorFunded||!f.buyerOwner||!f.sellerOwner||f.buyerOwner===f.sellerOwner||!["buy","sell"].includes(f.aggressor))continue;
    const x=finite(f.gbp,"fill notional");if(!x)continue;ids.add(f.id);volume+=x;signed+=(f.aggressor==="buy"?1:-1)*x;
  }return {signed,volume};
}

function liquidityStatus({bidDepth,marketPrice,circulating}){
  finite(bidDepth);integer(circulating);if(circulating>CONFIG.supply)throw Error("Supply");if(marketPrice==null||circulating===0)return {ratio:null,status:"emergency"};
  finite(marketPrice,"market price",Number.MIN_VALUE);const r=bidDepth/(marketPrice*circulating);
  return {ratio:r,status:r>.25?"healthy":r>=.15?"monitored":r>=.08?"restricted":"emergency"};
}

function slippage({orderGBP,depthGBP}){finite(orderGBP);finite(depthGBP);if(!depthGBP)return {estimate:null,allowed:false};const raw=.001+.5*(orderGBP/depthGBP)**2;return {estimate:Math.min(.10,raw),allowed:raw<=.10,raw};}

function exitRisk(x){return .25*finite(x.inactivity,"inactivity",0,1)+.20*finite(x.selling,"selling",0,1)+.20*finite(x.withdrawal,"withdrawal",0,1)+.15*finite(x.identity,"identity",0,1)+.10*finite(x.deletion,"deletion",0,1)+.10*finite(x.compliance,"compliance",0,1)}

function inactivityPenalty(days,previousDays=0){finite(days);finite(previousDays);const target=d=>Math.min(.15,.0025*Math.max(0,d-30));return Math.max(0,Math.log1p(-target(previousDays))-Math.log1p(-target(days)))}

function creatorVested({eligibleDays,completedMonths}){integer(eligibleDays);integer(completedMonths);return eligibleDays<90?0:10000+2500*Math.min(36,completedMonths)}

function creatorSaleLimit({circulating,averageDailyTokens,limitPrice,vestedUnsold,soldToday=0,cashSoldToday=0,restricted=false,noticeApproved=false}){
  integer(circulating);finite(averageDailyTokens);finite(limitPrice,"price",Number.MIN_VALUE);integer(vestedUnsold);integer(soldToday);finite(cashSoldToday);
  if(circulating>CONFIG.supply||vestedUnsold>CONFIG.allocations.creator)throw Error("Supply");
  if(restricted)return 0;
  return Math.max(0,Math.floor(Math.min(.0025*circulating-soldToday,.10*averageDailyTokens-soldToday,(2500-cashSoldToday)/limitPrice,vestedUnsold,noticeApproved?Infinity:(499.99-cashSoldToday)/limitPrice)));
}

function circuitBreaker(moves){
  const checks=[["15m",-.08,"pause",2,2],["1h",-.15,"pause",10,3],["24h",-.25,"restricted-review",null,4],["7d",-.40,"stability-review",null,5],["15m",.10,"enhanced-monitoring",null,1],["1h",.20,"order-limits",null,2],["24h",.35,"cooling-review",null,3],["7d",1,"integrity-review",null,5]];
  let result={action:"normal",severity:0,minutes:0};
  for(const [window,threshold,action,minutes,severity] of checks){if(moves[window]==null)continue;const v=finite(moves[window],"return",-1);if((threshold<0?v<=threshold:v>=threshold)&&severity>result.severity)result={action,severity,minutes,window}}
  return result;
}

function tokenRelease({remainingPublic,demandTokens,liquiditySafeTokens,postReleaseRatio,estimatedDownside,halted=false}){integer(remainingPublic);integer(demandTokens);integer(liquiditySafeTokens);finite(postReleaseRatio);finite(estimatedDownside,"downside",0,1);if(remainingPublic>CONFIG.allocations.public-CONFIG.launch)throw Error("Public inventory");return halted||postReleaseRatio<.15||estimatedDownside>.02?0:Math.min(demandTokens,Math.floor(.01*remainingPublic),liquiditySafeTokens)}

function quoteTrade({quantity,pricePicopounds}){
  if(typeof quantity!=="bigint"||quantity<=0n||quantity>1000000n||typeof pricePicopounds!=="bigint"||pricePicopounds<=0n)throw Error("Invalid quote");
  const gross=(quantity*pricePicopounds+5000000000n)/10000000000n;if(gross<1n)throw Error("Notional below one penny");
  const fee=(gross*2n+50n)/100n,weights=[5n,2n,1n],parts=weights.map(w=>fee*w/8n),left=Number(fee-parts.reduce((s,x)=>s+x,0n));
  const ranks=weights.map((w,i)=>({i,rem:fee*w%8n})).sort((a,b)=>Number(b.rem-a.rem)||a.i-b.i);for(let i=0;i<left;i++)parts[ranks[i].i]++;
  return {grossPence:gross,buyerDebitPence:gross+fee,sellerCreditPence:gross,totalFeePence:fee,operatingPence:parts[0],stabilityPence:parts[1],fraudPence:parts[2]};
}

function referenceInterval({now,elapsedMs,previous,anchor24h,complete,halted,history,queue,freshEntries=[],activePosts=[],signedFlow=0,depthGBP=0,liquidityRatio=null,freshLiquidity=false,riskSeverity=0,evidence=0,inactiveLog=0}){
  finite(now);finite(elapsedMs,"elapsed",1,CONFIG.day);finite(previous,"price",Number.MIN_VALUE);finite(anchor24h,"anchor",Number.MIN_VALUE);
  if(!complete||halted)return {price:previous,status:halted?"halted":"stale",applied:0,history,queue};
  finite(signedFlow,"signed flow",-Infinity);finite(depthGBP);finite(inactiveLog);finite(riskSeverity,"severity",0,1);finite(evidence,"evidence",0,1);
  const active=new Set(activePosts),ids=new Set(),entries=[];
  for(const x of [...queue,...freshEntries]){
    if(!x.id||ids.has(x.id))throw Error("Duplicate queue entry");ids.add(x.id);
    finite(x.createdAt,"created",0,now);finite(x.original,"original",0,Math.log(1.05));finite(x.remaining,"remaining",0,x.original+1e-12);
    if(now-x.createdAt<14*CONFIG.day&&x.remaining>1e-12)entries.push({...x,releases:[...x.releases]});
  }
  const h=history.filter(x=>x.at>now-30*CONFIG.day);
  for(const x of h){finite(x.at,"history timestamp",0,now-1);finite(x.log,"applied",0)}
  let budget=Math.min(...CONFIG.windows.map(([ms,cap])=>Math.max(0,Math.log1p(cap)-h.filter(x=>x.at>now-ms).reduce((s,x)=>s+x.log,0))));
  const frac=elapsedMs/CONFIG.day;
  const market=.08*Math.tanh(signedFlow/Math.max(depthGBP,10))*frac;
  const liquidity=freshLiquidity&&liquidityRatio!==null?clamp(.10*(finite(liquidityRatio)-.25),-.02,.02)*frac:0;
  const risk=-Math.log(.95)*riskSeverity*evidence*frac;
  const lower=anchor24h*.75,upper=anchor24h*1.25;
  const nonEngagement=clamp(previous*Math.exp(market+liquidity-risk-inactiveLog),lower,upper);
  budget=Math.min(budget,Math.max(0,Math.log(upper/nonEngagement)));
  let applied=0;
  entries.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  const freshIds=new Set(freshEntries.map(e=>e.id));
  for(const e of entries){
    if(budget<=1e-12)break;
    const isFresh=freshIds.has(e.id);
    if(!isFresh&&(now-e.createdAt<CONFIG.day||!active.has(e.post)))continue;
    const past=e.releases.filter(x=>x.at>now-CONFIG.day);const used=past.reduce((s,x)=>s+x.log,0);
    const allowance=isFresh?e.remaining:Math.max(0,.2*e.original-used);
    const take=Math.min(e.remaining,budget,allowance);
    if(take>0){e.remaining-=take;budget-=take;applied+=take;if(!isFresh)past.push({at:now,log:take});e.releases=past}
  }
  if(applied>0)h.push({at:now,log:applied});
  return {price:clamp(nonEngagement*Math.exp(applied),lower,upper),status:"calculated",applied,components:{market,liquidity,risk,inactiveLog,nonEngagementLog:Math.log(nonEngagement/previous)},history:h,queue:entries.filter(e=>e.remaining>1e-12),deferred:entries.reduce((s,e)=>s+Math.max(0,e.remaining),0)};
}

function selfTest(){
 let count=0;const ok=(v,m)=>{if(!v)throw Error("Test failed: "+m);count++};
 ok(Object.values(CONFIG.allocations).reduce((a,b)=>a+b,0)===1000000,"supply");
 ok(creatorVested({eligibleDays:89,completedMonths:0})===0,"cliff");ok(creatorVested({eligibleDays:90,completedMonths:0})===10000,"vesting");ok(creatorVested({eligibleDays:1200,completedMonths:36})===100000,"vested");
 ok(fraudScore([{weight:.5,confidence:1},{weight:.5,confidence:0}])===.5,"risk");ok(fraudTreatment(.7)==="excluded","fraud hold");
 const day=CONFIG.day,ev={id:"a",actor:"person",post:"p",type:"like",relationship:"established",eligible:true,at:day,publishedAt:day,fraud:0,trust:1,accountAgeHours:1000,uniqueness:1,authenticity:1};
 let e=scoreEvents([ev,{...ev,id:"b"},{...ev,id:"c",fraud:.8}],{now:day+3600000,dayStart:day,followers:100});ok(e.posts.p.raw===1&&e.excluded===2,"dedupe and risk");
 ok(Object.keys(scoreEvents([ev],{now:day+1,dayStart:day,followers:100}).posts).length===0,"confirmation");
 e=scoreEvents(Array.from({length:10},(_,i)=>({...ev,id:String(i),post:String(i),type:"comment",commentQuality:1})),{now:day+3600000,dayStart:day,followers:100});ok(Math.abs(Object.values(e.posts).reduce((s,x)=>s+x.raw,0)-12)<1e-9,"actor cap");
 const a={oldEngaged:100,oldReached:100,newEngaged:100,newReached:100,nonEngaged:100,nonReached:100,newFollows:100,nonViewers:100,sharers:100,viewers:100,priorViewers:10,clusterShares:Array(10).fill(.1),passRate:1,baselineNonReach:10,activeHours:3};
 const ps=postScore({normalized:100,uniqueUsers:300,interactions:300},a);ok(ps.viral&&ps.uplift<=.05&&ps.score<=100,"viral");
 const n=newEntitlement({post:"p",scoreLog:ps.entitlementLog,now:day});ok(newEntitlement({post:"p",scoreLog:ps.entitlementLog,creditedHighWater:n.highWater,now:day+1}).entry===null,"no rescore");
 const fill={id:"f",buyerOwner:"a",sellerOwner:"b",settled:true,verified:true,aggressor:"buy",gbp:100};ok(qualifiedFlow([fill,fill,{...fill,id:"x",related:true}]).signed===100,"flow dedupe");
 ok(liquidityStatus({bidDepth:10,marketPrice:1,circulating:100}).status==="restricted","liquidity");
 ok(!slippage({orderGBP:100,depthGBP:100}).allowed,"slippage");ok(!slippage({orderGBP:1,depthGBP:0}).allowed,"zero depth");
 ok(circuitBreaker({"15m":-.09,"7d":-.41}).action==="stability-review","circuit");
 ok(tokenRelease({remainingPublic:450000,demandTokens:10000,liquiditySafeTokens:10000,postReleaseRatio:.2,estimatedDownside:.01})===4500,"release");
 ok(creatorSaleLimit({circulating:100000,averageDailyTokens:1000,limitPrice:1,vestedUnsold:10000})===100,"creator limit");
 const q=quoteTrade({quantity:100n,pricePicopounds:1000000000000n});ok(q.buyerDebitPence===10200n&&q.sellerCreditPence===10000n&&q.operatingPence===125n&&q.stabilityPence===50n&&q.fraudPence===25n,"fee split");
 for(let i=1n;i<=100n;i++){const q=quoteTrade({quantity:1n,pricePicopounds:i*10000000000n});ok(q.buyerDebitPence===q.sellerCreditPence+q.operatingPence+q.stabilityPence+q.fraudPence,"fee conservation");}
 const fresh=Array.from({length:10},(_,i)=>newEntitlement({post:String(i),scoreLog:Math.log(1.05),now:day}).entry);
 const base={now:day,elapsedMs:300000,previous:.000006,anchor24h:.000006,complete:true,halted:false,history:[],queue:[]};
 let r=referenceInterval({...base,freshEntries:fresh});ok(r.price<=base.previous*1.03+1e-15&&r.deferred>0,"hourly cap queue");
 const r2=referenceInterval({...base,now:day+300000,previous:r.price,history:r.history,queue:r.queue});ok(r2.applied<1e-12,"no early release");
 let prior=r,price=r.price;
 for(let i=1;i<=31;i++){let time=day+i*day;prior=referenceInterval({...base,now:time,elapsedMs:day,previous:price,anchor24h:price,history:prior.history,queue:prior.queue,freshEntries:Array.from({length:10},(_,j)=>newEntitlement({post:i+"-"+j,scoreLog:Math.log(1.05),now:time}).entry),activePosts:prior.queue.map(x=>x.post)});price=prior.price;for(const [ms,c] of CONFIG.windows)ok(prior.history.filter(x=>x.at>time-ms).reduce((s,x)=>s+x.log,0)<=Math.log1p(c)+1e-10,"rolling budget");}
 ok(referenceInterval({...base,complete:false}).price===base.previous,"stale freeze");
 ok(inactivityPenalty(40,40)===0,"no repeated inactivity");
 return count;
}

export {CONFIG,clamp,finite,integer,ratio,fraudScore,fraudTreatment,ageFactor,confirmationMs,scoreEvents,postScore,newEntitlement,qualifiedFlow,liquidityStatus,slippage,exitRisk,inactivityPenalty,creatorVested,creatorSaleLimit,circuitBreaker,tokenRelease,quoteTrade,referenceInterval,selfTest};
