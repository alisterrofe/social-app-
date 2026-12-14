// v3 paper-policy calculations. No real funds. Durable identity, event, auction and risk state required.
const C={"supply":1000000,"launch":100000,"immediatePrice":0.001,"openingMax":0.1,"day":86400000,"graceDays":30,"feeLowBps":200,"feeHighBps":2000,"feeLowPrice":1000000000n,"feeHighPrice":100000000000n,"curve":[[100,2.5],[1000,2],[10000,1.5],[100000,1],[1000000,0.75],[10000000,0.5]]};

function num(v,name,min=0,max=Infinity){if(!Number.isFinite(v)||v<min||v>max)throw Error("Invalid "+name);return v}

function count(v,name){if(!Number.isSafeInteger(v)||v<0)throw Error("Invalid "+name);return v}

function cap(x,a,b){return Math.max(a,Math.min(b,x))}

function launchState({route,createdAt,now,verified=false,dataReady=false,creatorAccepted=false}){
 num(createdAt,"created");num(now,"now",createdAt);if(!["immediate","30day"].includes(route))throw Error("Invalid route");
 const ageDays=Math.floor((now-createdAt)/C.day),grace=ageDays<30;
 const state=!verified?"verification-required":route==="immediate"?"ready-for-opening-auction":grace?"pre-market":!dataReady?"valuation-pending":!creatorAccepted?"valuation-review":"ready-for-opening-auction";
 return {state,ageDays,grace,inactivityEligible:!grace,route,reference:route==="immediate"?C.immediatePrice:null};
}

function initialValuation({followers,engagedFollowers,returningEngaged,eligibleEngagementDays,verifiedPreorders,completeDays=30,verified=false,fraudClear=false}){
 for(const [k,v] of Object.entries({followers,engagedFollowers,returningEngaged,eligibleEngagementDays,verifiedPreorders,completeDays}))count(v,k);
 if(engagedFollowers>followers||returningEngaged>engagedFollowers||eligibleEngagementDays>30||completeDays>30)throw Error("Invalid audience counts");
 // Require a complete, verified 30-day observation; low count is permitted but shrunk.
 if(completeDays!==30||!verified||!fraudClear)return {status:"provisional",price:null};
 const engagement=engagedFollowers/(followers+20);
 const retention=engagedFollowers?returningEngaged/(engagedFollowers+20):0;
 const sustained=eligibleEngagementDays/30;
 const intent=cap(verifiedPreorders/Math.max(followers,100),0,1);
 const size=1+Math.sqrt(followers/100);
 const quality=1+1.5*engagement+.5*retention+.25*sustained+.10*intent;
 const unrounded=C.immediatePrice*size*quality;
 const price=Math.round(cap(unrounded,C.immediatePrice,C.openingMax)*1e6)/1e6;
 return {status:"ready",price,unrounded,fdv:price*C.supply,launchIndicative:price*C.launch,components:{size,engagement,retention,sustained,intent,quality},capped:unrounded>C.openingMax};
}

function growthMultiplier(followers){
 count(followers,"followers");
 if(followers<=C.curve[0][0])return C.curve[0][1];
 for(let i=1;i<C.curve.length;i++){const [hi,b]=C.curve[i],[lo,a]=C.curve[i-1];if(followers<=hi){const t=Math.log10(followers/lo)/Math.log10(hi/lo);return a+(b-a)*t;}}
 return C.curve.at(-1)[1];
}

function followerGrowth({followers,engagedFollowers,normalUplift,viralUplift=0,creatorTrust=1}){
 count(followers,"followers");count(engagedFollowers,"engaged followers");if(engagedFollowers>followers)throw Error("Engaged exceeds cohort");
 num(normalUplift,"normal",0,.025);num(viralUplift,"viral",0,.025);num(creatorTrust,"trust",0,1);
 // v2 normal/viral inputs already trust-adjusted; new bonus alone uses creator trust.
 const rawRate=followers?engagedFollowers/followers:0,adjustedRate=engagedFollowers/(followers+20),multiplier=growthMultiplier(followers);
 const bonus=.025*adjustedRate*multiplier*creatorTrust;
 const uplift=cap(normalUplift+viralUplift+bonus,0,.05);
 return {rawRate,adjustedRate,multiplier,bonus,uplift,entitlementLog:Math.log1p(uplift)};
}

function graceInactivity({createdAt,now,inactiveDays,previousEffectiveDays=0,approvedBreak=false}){
 num(createdAt,"created");num(now,"now",createdAt);num(inactiveDays,"inactive");num(previousEffectiveDays,"previous");
 const age=(now-createdAt)/C.day;if(age<=30||approvedBreak)return {inactiveLog:0,engagementFactor:1,status:"grace-or-break"};
 // No penalty for elapsed grace days; inactivity clock restarts when grace ends.
 const days=Math.min(inactiveDays,age-30),prev=Math.min(previousEffectiveDays,days);
 const target=d=>Math.min(.15,.0025*Math.max(0,d-30));
 return {inactiveLog:Math.max(0,Math.log1p(-target(prev))-Math.log1p(-target(days))),engagementFactor:days>=15&&days<=30?.9:1,status:days>90?"inactive-market":days>60?"purchase-review":"normal"};
}

function monthlyReview({now,lastReviewAt,currentReference,targetReference,complete,halted}){
 num(lastReviewAt,"last review");num(now,"now",lastReviewAt);num(currentReference,"reference",Number.MIN_VALUE);num(targetReference,"target",Number.MIN_VALUE);
 if(now-lastReviewAt<30*C.day)return {status:"not-due",logAdjustment:0};
 if(!complete||halted)return {status:"pending-review",logAdjustment:0};
 // Proposed adjustment only; apply via existing rolling budgets/queue for positive changes and 10% reference downside cap.
 return {status:"review",logAdjustment:cap(Math.log(targetReference/currentReference),Math.log(.95),Math.log(1.05)),targetReference,marketReset:false};
}

function feeBps(pricePicopounds){
 if(typeof pricePicopounds!=="bigint"||pricePicopounds<=0n)throw Error("Invalid price");
 if(pricePicopounds<=C.feeLowPrice)return 200n;if(pricePicopounds>=C.feeHighPrice)return 2000n;
 const span=C.feeHighPrice-C.feeLowPrice;
 return 200n+((pricePicopounds-C.feeLowPrice)*1800n+span/2n)/span;
}

function quoteTradeV3({quantity,pricePicopounds}){
 if(typeof quantity!=="bigint"||quantity<=0n||quantity>1000000n)throw Error("Invalid quantity");
 const rate=feeBps(pricePicopounds),gross=(quantity*pricePicopounds+5000000000n)/10000000000n;
 if(gross<1n)throw Error("Notional below one penny");
 const fee=(gross*rate+5000n)/10000n;
 const weights=[5n,2n,1n],parts=weights.map(w=>fee*w/8n),left=Number(fee-parts.reduce((s,v)=>s+v,0n));
 const rank=weights.map((w,i)=>({i,r:fee*w%8n})).sort((a,b)=>Number(b.r-a.r)||a.i-b.i);
 for(let i=0;i<left;i++)parts[rank[i].i]++;
 return {grossPence:gross,buyerDebitPence:gross+fee,sellerCreditPence:gross,totalFeePence:fee,operatingPence:parts[0],stabilityPence:parts[1],fraudPence:parts[2],feeBps:rate};
}

function bandFloor(anchorPicopounds){if(typeof anchorPicopounds!=="bigint"||anchorPicopounds<=0n)throw Error("Invalid anchor");return (anchorPicopounds*9n+9n)/10n}

function marketGuard({now,dayOpen,rolling24hOpen,proposedPrice,halt=null,incidents=[]}){
 num(now,"now");if(typeof proposedPrice!=="bigint"||proposedPrice<=0n)throw Error("Invalid proposed price");
 const a=bandFloor(dayOpen),b=bandFloor(rolling24hOpen),floor=a>b?a:b;
 if(halt)return {action:"halted",floor,review:halt.review===true};
 // incidents are distinct verified halts, not repeated attempts, provided by durable server ledger.
 const distinct=new Set(incidents.filter(x=>x.at>now-30*C.day&&x.at<=now&&x.id).map(x=>x.id)).size;
 if(proposedPrice<floor)return {action:"halt",floor,minimumResumeAt:now+3600000,extendedReviewAt:now+C.day,review:distinct+1>=3};
 if(proposedPrice===floor)return {action:"at-limit",floor,review:distinct>=3};
 return {action:"allow",floor,review:distinct>=3};
}

function reopenMarket({now,haltedAt,dayOpen,rolling24hOpen,auctionPrice,investigationClear,independentAuction,adequateDepth,approved,disclosedReanchor=false,reviewRequired=false}){
 num(haltedAt,"halted");num(now,"now",haltedAt);
 const a=bandFloor(dayOpen),b=bandFloor(rolling24hOpen),floor=a>b?a:b;
 if(now-haltedAt<3600000)return {action:"cooling",floor};
 if(!investigationClear||!independentAuction||!adequateDepth||!approved||reviewRequired)return {action:"review",floor};
 if(typeof auctionPrice!=="bigint"||auctionPrice<=0n)return {action:"no-clearing-price",floor};
 if(auctionPrice>=floor)return {action:"reopen",floor,anchorReset:false};
 if(now-haltedAt>=C.day&&disclosedReanchor)return {action:"reopen-reanchored",floor,anchorReset:true,newAnchor:auctionPrice};
 return {action:"extended-halt",floor};
}

function referenceDownside({anchor24h,previous,proposed}){
 num(anchor24h,"anchor",Number.MIN_VALUE);num(previous,"previous",Number.MIN_VALUE);num(proposed,"proposal",Number.MIN_VALUE);
 const floor=anchor24h*.9;return {reference:Math.max(floor,proposed),riskReview:proposed<floor,unappliedDownside:Math.max(0,floor-proposed)};
}

function testV3(){
 let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++};
 const d=C.day,now=31*d;
 ok(launchState({route:"30day",createdAt:0,now:29*d,verified:true}).state==="pre-market","pre-market");
 ok(launchState({route:"immediate",createdAt:0,now:0,verified:true}).reference===.001,"immediate");
 ok(launchState({route:"30day",createdAt:0,now:30*d,verified:true,dataReady:true,creatorAccepted:true}).state==="ready-for-opening-auction","opening");
 ok(initialValuation({followers:0,engagedFollowers:0,returningEngaged:0,eligibleEngagementDays:0,verifiedPreorders:0,verified:true,fraudClear:true}).price===.001,"base");
 ok(initialValuation({followers:1000000,engagedFollowers:0,returningEngaged:0,eligibleEngagementDays:0,verifiedPreorders:0,verified:true,fraudClear:true}).price===.1,"cap");
 ok(initialValuation({followers:10,engagedFollowers:5,returningEngaged:0,eligibleEngagementDays:4,verifiedPreorders:0,completeDays:29,verified:true,fraudClear:true}).price===null,"incomplete");
 const g=followerGrowth({followers:9,engagedFollowers:5,normalUplift:0});ok(Math.abs(g.rawRate-5/9)<1e-12&&g.multiplier===2.5&&g.bonus>0,"small growth");
 for(let i=1;i<C.curve.length;i++)ok(growthMultiplier(C.curve[i][0])<growthMultiplier(C.curve[i-1][0]),"progression");
 ok(followerGrowth({followers:100,engagedFollowers:100,normalUplift:.025,viralUplift:.025}).uplift===.05,"post cap");
 ok(graceInactivity({createdAt:0,now:29*d,inactiveDays:29}).inactiveLog===0,"grace");
 ok(graceInactivity({createdAt:0,now:31*d,inactiveDays:31}).inactiveLog===0,"post grace clock");
 ok(graceInactivity({createdAt:0,now:61*d,inactiveDays:61,previousEffectiveDays:30}).inactiveLog>0,"incremental inactivity after grace");
 ok(monthlyReview({now:29*d,lastReviewAt:0,currentReference:.01,targetReference:.02,complete:true}).status==="not-due","review timing");
 ok(monthlyReview({now:30*d,lastReviewAt:0,currentReference:.01,targetReference:.02,complete:true}).logAdjustment===Math.log(1.05),"review cap");
 ok(feeBps(1000000000n)===200n&&feeBps(100000000000n)===2000n,"fee ends");
 let prev=0n;for(let i=1n;i<=100n;i++){const p=i*1000000000n,q=quoteTradeV3({quantity:10000n,pricePicopounds:p});ok(q.feeBps>=prev&&q.buyerDebitPence===q.sellerCreditPence+q.operatingPence+q.stabilityPence+q.fraudPence,"fee monotonic/conservation");prev=q.feeBps;}
 const base={now,dayOpen:1000n,rolling24hOpen:1000n,proposedPrice:899n};
 ok(marketGuard(base).action==="halt","10% halt");
 ok(marketGuard({...base,proposedPrice:900n}).action==="at-limit","band");
 ok(marketGuard({...base,dayOpen:800n}).action==="halt","rolling midnight");
 ok(marketGuard({...base,incidents:[{id:"x",at:now-d},{id:"y",at:now-2*d}]}).review,"repeat");
 const r={now,haltedAt:now-3600000,dayOpen:1000n,rolling24hOpen:1000n,auctionPrice:900n,investigationClear:true,independentAuction:true,adequateDepth:true,approved:true};
 ok(reopenMarket(r).action==="reopen","reopen");
 ok(reopenMarket({...r,haltedAt:now-1}).action==="cooling","cooling");
 ok(reopenMarket({...r,auctionPrice:800n}).action==="extended-halt","no artificial floor");
 ok(reopenMarket({...r,auctionPrice:800n,haltedAt:now-d,disclosedReanchor:true}).anchorReset,"honest repricing");
 ok(referenceDownside({anchor24h:1,previous:1,proposed:.8}).reference===.9,"reference cap");
 return n;
}

export {C,num,count,cap,launchState,initialValuation,growthMultiplier,followerGrowth,graceInactivity,monthlyReview,feeBps,quoteTradeV3,bandFloor,marketGuard,reopenMarket,referenceDownside,testV3};
