// V4 paper-only calculations; no actual funds, identity verification or settlement.
const V4={"supply":1000000,"base":0.001,"day":86400000,"allocations":{"creator":100000,"initialPublic":100000,"futurePublic":350000,"followerRewards":150000,"creatorGrowth":100000,"stability":100000,"promotion":50000,"emergency":50000},"feeBps":200,"launchCap":2,"minimumBuyers":10,"maxOwnerShare":0.1};
function valid(x,n="input",lo=0,hi=Infinity){if(!Number.isFinite(x)||x<lo||x>hi)throw Error("Invalid "+n);return x}

function whole(x,n="quantity",hi=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(x)||x<0||x>hi)throw Error("Invalid "+n);return x}

function clamp4(x,a,b){return Math.max(a,Math.min(b,x))}

function launchMode({route,verified,daysAssessed=0,approved=false,marketExists=false}){whole(daysAssessed);if(marketExists)return "existing-market";if(!["social","immediate","30day"].includes(route))throw Error("Invalid route");if(route==="social")return "social-only";if(!verified)return "verification-required";if(route==="30day"&&daysAssessed<30)return "pre-market";return approved?"opening-auction":"assessment-pending"}

function launchAssessment({followers,activeRate,engagement,retention,trust,qualifiedCommittedGBP,requestedTokens,liquiditySafeTokens,complete=true,verified=true,fraudClear=true,platformCap=V4.launchCap}){
 whole(followers,"followers");valid(activeRate,"active",0,1);for(const [k,v] of Object.entries({engagement,retention,trust}))valid(v,k,0,100);valid(qualifiedCommittedGBP,"committed");whole(requestedTokens,"requested",100000);whole(liquiditySafeTokens,"safe supply",100000);valid(platformCap,"cap",.001,2);
 const active=followers*activeRate,A=100*(1-Math.exp(-active/25000)),E=engagement,R=retention,T=trust,D=100*(1-Math.exp(-qualifiedCommittedGBP/10000));
 const score=.25*A+.30*E+.25*D+.10*R+.10*T;
 const band=score<20?["Minimum activity",.001,.001]:score<40?["Emerging",.002,.005]:score<60?["Developing",.005,.025]:score<75?["Established",.025,.1]:score<90?["Major creator",.1,1]:["Exceptional",1,platformCap];
 const factors={audience:1+19*(A/100)**2,engagement:1+4*(E/100)**2,demand:1+19*(D/100)**2,trust:.5+.5*T/100};
 const preliminary=.001*Object.values(factors).reduce((a,b)=>a*b,1);
 const supply=Math.min(requestedTokens,liquiditySafeTokens,100000);
 const liquidityPrice=supply?qualifiedCommittedGBP/supply:0;
 const candidate=Math.min(preliminary,liquidityPrice,platformCap,band[2]);
 const price=Math.floor(candidate*1e6+1e-9)/1e6;
 return {status:!complete||!verified||!fraudClear?"pending":!supply||price<.001?"insufficient-support":"auction-required",score,band:band[0],bandLow:band[1],bandHigh:band[2],scores:{A,E,D,R,T},factors,preliminary,liquidityPrice,supply,price:complete&&verified&&fraudClear&&supply&&price>=.001?price:null};
}

function qualifiedDemand(reservations){const owners=new Set();let intent=0,committed=0;for(const r of reservations){if(!r.owner||owners.has(r.owner)||!r.verified||r.related||r.creatorFunded||r.suspect)continue;const value=valid(r.intendedGBP,"intent"),trust=valid(r.trust,"trust",0,1),confidence=valid(r.fundingConfidence,"funding",0,1);owners.add(r.owner);intent+=value*trust*confidence;if(r.fundsReserved===true)committed+=Math.min(value,valid(r.reservedGBP,"reserved"))*trust*confidence;}return {qualifiedIntentGBP:intent,qualifiedCommittedGBP:committed,independentOwners:owners.size};}

function auction({supply,bids,capPrice,minPrice=1000000000n}){
 whole(supply,"supply",100000);if(supply<1||typeof capPrice!=="bigint"||capPrice<minPrice)return {status:"no-clearing"};
 const ownerCap=Math.floor(supply*V4.maxOwnerShare),seen=new Set(),eligible=[];
 for(const b of bids){if(!b.owner||seen.has(b.owner)||!b.verified||b.related||b.creatorFunded||b.suspect||typeof b.maxPrice!=="bigint"||b.maxPrice<minPrice||typeof b.reservedPence!=="bigint"||b.reservedPence<0n)continue;whole(b.quantity,"bid quantity",100000);const q=Math.min(ownerCap,b.quantity);if(!q)continue;const quote=quoteV4({quantity:BigInt(q),pricePicopounds:b.maxPrice,qualified:true});if(b.reservedPence<quote.buyerDebitPence)continue;seen.add(b.owner);eligible.push({...b,quantity:q});}
 if(eligible.length<V4.minimumBuyers)return {status:"no-clearing"};
 const levels=[...new Set(eligible.map(b=>b.maxPrice>capPrice?capPrice:b.maxPrice))].sort((a,b)=>a>b?-1:a<b?1:0);
 const clearing=levels.find(p=>eligible.filter(b=>b.maxPrice>=p).reduce((s,b)=>s+b.quantity,0)>=supply);
 if(clearing===undefined)return {status:"no-clearing"};
 const winners=eligible.filter(b=>b.maxPrice>=clearing).sort((a,b)=>a.maxPrice>b.maxPrice?-1:a.maxPrice<b.maxPrice?1:a.owner.localeCompare(b.owner));
 // Pro rata within each equally priced tier; deterministic remainder order; no special creator priority.
 let remaining=supply;const fills=[];
 for(const level of [...new Set(winners.map(b=>b.maxPrice))]){
  const tier=winners.filter(b=>b.maxPrice===level),total=tier.reduce((s,b)=>s+b.quantity,0),take=Math.min(total,remaining);if(take<=0)break;
  const allocations=tier.map(b=>({b,q:Math.floor(take*b.quantity/total),rem:(take*b.quantity)%total}));
  let extra=take-allocations.reduce((s,x)=>s+x.q,0);allocations.sort((a,b)=>b.rem-a.rem||a.b.owner.localeCompare(b.b.owner));for(let i=0;i<extra;i++)allocations[i].q++;
  for(const {b,q} of allocations){if(!q)continue;const quote=quoteV4({quantity:BigInt(q),pricePicopounds:clearing,qualified:true});fills.push({owner:b.owner,quantity:q,chargePence:quote.buyerDebitPence,refundPence:b.reservedPence-quote.buyerDebitPence});}remaining-=take;
 }
 if(remaining||fills.length<V4.minimumBuyers)return {status:"no-clearing"};
 const filledOwners=new Set(fills.map(f=>f.owner));return {status:"cleared",pricePicopounds:clearing,fills,unallocatedRefunds:eligible.filter(b=>!filledOwners.has(b.owner)).map(b=>({owner:b.owner,refundPence:b.reservedPence}))};
}

function splitPence(total,weights){if(typeof total!=="bigint"||total<0n)throw Error("Invalid money");const w=weights.map(BigInt),sum=w.reduce((a,b)=>a+b,0n),parts=w.map(x=>total*x/sum),order=w.map((x,i)=>({i,r:total*x%sum})).sort((a,b)=>Number(b.r-a.r)||a.i-b.i);let left=Number(total-parts.reduce((a,b)=>a+b,0n));for(let i=0;i<left;i++)parts[order[i].i]++;return parts}

function quoteV4({quantity,pricePicopounds,qualified=false}){if(typeof quantity!=="bigint"||quantity<=0n||quantity>1000000n||typeof pricePicopounds!=="bigint"||pricePicopounds<=0n)throw Error("Invalid quote");const gross=(quantity*pricePicopounds+5000000000n)/10000000000n;if(gross<1n)throw Error("Notional below penny");const fee=(gross*2n+50n)/100n,[operating,creator,stability,fraud]=splitPence(fee,[85,60,35,20]);return {grossPence:gross,buyerDebitPence:gross+fee,sellerCreditPence:gross,totalFeePence:fee,operatingPence:operating,creatorPence:qualified?creator:0n,creatorPendingPence:qualified?0n:creator,stabilityPence:stability,fraudPence:fraud}}

function launchProceeds(netPence){const [creator,liquidity,stability,operating,fraud]=splitPence(netPence,[30,40,10,15,5]);return {creatorEntitlementPence:creator,liquidityPence:liquidity,stabilityPence:stability,operatingPence:operating,fraudPence:fraud}}

function creatorEntitlement({entitlementPence,activeDays,activeMonths,launched,clear,alreadyPaidPence=0n}){whole(activeDays);whole(activeMonths);if(typeof entitlementPence!=="bigint"||entitlementPence<0n||typeof alreadyPaidPence!=="bigint"||alreadyPaidPence<0n||alreadyPaidPence>entitlementPence)throw Error("Invalid entitlement");const percent=launched?10+(activeDays>=90?20:0)+(activeDays>=90&&activeMonths>=6?25:0)+(activeDays>=90&&activeMonths>=12?45:0):0;const vested=entitlementPence*BigInt(percent)/100n;return {vestedPence:vested,payablePence:clear&&vested>alreadyPaidPence?vested-alreadyPaidPence:0n}}

function vestedV4({completedMonths,pausedMonths=0,launched=true}){whole(completedMonths);whole(pausedMonths);if(pausedMonths>completedMonths)throw Error("Invalid pause");return launched?10000+2500*clamp4(completedMonths-pausedMonths-12,0,36):0}

function exitAction(score){valid(score,"risk",0,1);return score<.3?"normal":score<.5?"monitor":score<.7?"reduce-sales":score<.85?"pause-sales-transfers":"integrity-review"}

function saleLimitV4({daysSinceLaunch,unlockedBalance,startDayUnlocked=unlockedBalance,circulating,qualifiedVolumeGBP,limitPrice,soldToday=0,cashSoldToday=0,exitRisk=0,liquidityRatio=0,halted=false,noticeApproved=false}){whole(daysSinceLaunch);whole(unlockedBalance,"unlocked",100000);whole(startDayUnlocked,"start balance",100000);whole(circulating,"circulating",1000000);whole(soldToday);valid(qualifiedVolumeGBP,"volume");valid(limitPrice,"price",Number.MIN_VALUE);valid(cashSoldToday,"cash sold");valid(liquidityRatio,"liquidity");const action=exitAction(exitRisk);if(daysSinceLaunch<30||halted||liquidityRatio<.15||exitRisk>=.7)return 0;const factor=exitRisk>=.5?.5:1;return Math.max(0,Math.floor(Math.min(unlockedBalance,.1*startDayUnlocked*factor-soldToday,.0025*circulating*factor-soldToday,.05*qualifiedVolumeGBP/limitPrice*factor-soldToday,(2500*factor-cashSoldToday)/limitPrice,noticeApproved?Infinity:(499.99-cashSoldToday)/limitPrice)))}

function demandSupport({qualifiedNetPurchasesGBP,requiredDemandGBP,liquidityRatio,target=.25}){valid(qualifiedNetPurchasesGBP,"net",-Infinity);valid(requiredDemandGBP,"required",Number.MIN_VALUE);valid(liquidityRatio,"liquidity");valid(target,"target",Number.MIN_VALUE);const demand=clamp4(qualifiedNetPurchasesGBP/requiredDemandGBP,0,1),liquidity=clamp4(liquidityRatio/target,0,1);return {demand,liquidity,factor:demand*liquidity}}

function movementPolicy({route,daysSinceLaunch}){whole(daysSinceLaunch);const fresh=route==="immediate"&&daysSinceLaunch<30;return {newMarket:fresh,engagementDaily:fresh?.10:.12,referenceUp:fresh?.20:.25,referenceDown:fresh?.20:.25,actualTradingDown:.10,creatorSaleBlocked:daysSinceLaunch<30}}

function releaseV4({remaining,demandTokens,liquiditySafeTokens,postReleaseRatio,estimatedDownside,halted=false,distributed=false}){whole(remaining,"remaining",350000);whole(demandTokens);whole(liquiditySafeTokens);valid(postReleaseRatio,"ratio");valid(estimatedDownside,"downside",0,1);return halted||!distributed||postReleaseRatio<.25||estimatedDownside>.02?0:Math.min(demandTokens,Math.floor(.01*remaining),liquiditySafeTokens)}

function testV4(){let n=0;const ok=(v,m)=>{if(!v)throw Error(m);n++};ok(Object.values(V4.allocations).reduce((a,b)=>a+b,0)===1000000,"supply");ok(launchMode({route:"social",verified:false})==="social-only","social");ok(launchMode({route:"30day",verified:true,daysAssessed:29})==="pre-market","grace");ok(launchMode({route:"immediate",verified:true,marketExists:true})==="existing-market","no reset");
 const input={followers:100000,activeRate:.5,engagement:85,retention:80,trust:100,qualifiedCommittedGBP:10000,requestedTokens:100000,liquiditySafeTokens:100000};let a=launchAssessment(input);ok(a.price<=.1&&a.status==="auction-required","demand support");ok(launchAssessment({...input,qualifiedCommittedGBP:0}).price===null,"no demand");ok(launchAssessment({...input,complete:false}).price===null,"incomplete");
 ok(qualifiedDemand([{owner:"a",verified:true,intendedGBP:100,trust:1,fundingConfidence:1,fundsReserved:false}]).qualifiedCommittedGBP===0,"watchlist not funds");
 for(let i=1n;i<=100n;i++){let q=quoteV4({quantity:1n,pricePicopounds:i*10000000000n,qualified:true});ok(q.buyerDebitPence===q.sellerCreditPence+q.operatingPence+q.creatorPence+q.stabilityPence+q.fraudPence,"fee conservation")}
 let q=quoteV4({quantity:100n,pricePicopounds:1000000000000n,qualified:true});ok(q.operatingPence===85n&&q.creatorPence===60n&&q.stabilityPence===35n&&q.fraudPence===20n,"100 GBP fee");ok(quoteV4({quantity:100n,pricePicopounds:1000000000000n}).creatorPence===0n,"qualified only");
 const p=launchProceeds(100000n);ok(p.creatorEntitlementPence===30000n&&p.liquidityPence===40000n,"launch split");ok(creatorEntitlement({entitlementPence:30000n,activeDays:0,activeMonths:0,launched:true,clear:true}).payablePence===3000n,"staged launch");
 for(const [m,v] of [[0,10000],[12,10000],[18,25000],[24,40000],[36,70000],[48,100000]])ok(vestedV4({completedMonths:m})===v,"vesting");
 const sale={daysSinceLaunch:30,unlockedBalance:10000,circulating:100000,qualifiedVolumeGBP:1000,limitPrice:.1,liquidityRatio:.3};ok(saleLimitV4(sale)===250,"sale cap");ok(saleLimitV4({...sale,daysSinceLaunch:29})===0,"first month");ok(saleLimitV4({...sale,exitRisk:.75})===0,"exit");
 ok(demandSupport({qualifiedNetPurchasesGBP:50,requiredDemandGBP:100,liquidityRatio:.125}).factor===.25,"support");ok(movementPolicy({route:"immediate",daysSinceLaunch:10}).engagementDaily===.1,"new market");ok(releaseV4({remaining:350000,demandTokens:9999,liquiditySafeTokens:9999,postReleaseRatio:.3,estimatedDownside:.01,distributed:true})===3500,"release");
 const bids=Array.from({length:10},(_,i)=>({owner:"u"+i,verified:true,maxPrice:1000000000n,quantity:10000,reservedPence:1020n}));ok(auction({supply:100000,bids,capPrice:1000000000n}).status==="cleared","auction");ok(auction({supply:100000,bids:bids.slice(0,9),capPrice:1000000000n}).status==="no-clearing","independence");
 return n}
export {V4,valid,whole,clamp4,launchMode,launchAssessment,qualifiedDemand,auction,splitPence,quoteV4,launchProceeds,creatorEntitlement,vestedV4,exitAction,saleLimitV4,demandSupport,movementPolicy,releaseV4,testV4};
