// V4 reference calculation only. Actual trades clear independently; durable event/queue state and verification external.
function referenceV4({now,elapsedMs,previous,anchor24h,route,daysSinceLaunch,complete,halted,history=[],queue=[],freshEntries=[],activePosts=[],signedFlowGBP=0,bidDepthGBP=0,circulatingMarketGBP=0,liquidityRatio=null,freshLiquidity=false,riskSeverity=0,evidence=0,inactiveLog=0}){
 const day=86400000,log=Math.log,cl=(v,a,b)=>Math.min(b,Math.max(a,v));
 const check=(v,min=0,max=Infinity)=>{if(!Number.isFinite(v)||v<min||v>max)throw Error("Invalid reference input");return v};
 check(now);check(elapsedMs,1,day);check(previous,Number.MIN_VALUE);check(anchor24h,Number.MIN_VALUE);check(daysSinceLaunch);
 if(!["immediate","30day"].includes(route))throw Error("Invalid launch route");
 if(complete!==true||halted)return {price:previous,status:halted?"halted":"stale",applied:0,history,queue};
 check(signedFlowGBP,-Infinity);check(bidDepthGBP);check(circulatingMarketGBP);if(liquidityRatio!==null)check(liquidityRatio);check(riskSeverity,0,1);check(evidence,0,1);check(inactiveLog);
 const fresh=route==="immediate"&&daysSinceLaunch<30;
 const limits=[[3600000,.03],[day,fresh?.10:.12],[7*day,.35],[30*day,1]];
 const entries=[],ids=new Set(),active=new Set(activePosts),freshIds=new Set(freshEntries.map(e=>e.id));
 for(const x of [...queue,...freshEntries]){
  if(!x.id||ids.has(x.id))throw Error("Duplicate queue ID");ids.add(x.id);
  check(x.createdAt,0,now);check(x.original,0,Math.log1p(.05));check(x.remaining,0,x.original+1e-12);
  if(now-x.createdAt>=14*day||x.remaining<1e-12)continue;
  const releases=(x.releases||[]).filter(r=>r.at>now-day);
  for(const r of releases){check(r.at,0,now-1);check(r.log);}
  entries.push({...x,releases});
 }
 const h=history.filter(x=>x.at>now-30*day);
 for(const x of h){check(x.at,0,now-1);check(x.log);}
 let budget=Math.min(...limits.map(([ms,p])=>Math.max(0,Math.log1p(p)-h.filter(x=>x.at>now-ms).reduce((s,x)=>s+x.log,0))));
 const fraction=elapsedMs/day,market=.08*Math.tanh(signedFlowGBP/Math.max(bidDepthGBP,10))*fraction;
 const liquidity=freshLiquidity&&liquidityRatio!==null?cl(.10*(liquidityRatio-.25),-.02,.02)*fraction:0;
 const risk=-log(.95)*riskSeverity*evidence*fraction;
 const floor=anchor24h*(fresh?.80:.75),ceiling=anchor24h*(fresh?1.20:1.25);
 const non=cl(previous*Math.exp(market+liquidity-risk-inactiveLog),floor,ceiling);
 budget=Math.min(budget,Math.max(0,log(ceiling/non)));
 // Use only interval's not-yet-used signed, settled flow. The caller owns deduplication.
 const required=Math.max(10,.05*circulatingMarketGBP);
 const support=freshLiquidity&&liquidityRatio!==null&&bidDepthGBP>0?cl(signedFlowGBP/required,0,1)*cl(liquidityRatio/.25,0,1):0;
 let applied=0,eligible=[];
 for(const e of entries.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id))){
  const isFresh=freshIds.has(e.id);
  if(!isFresh&&(now-e.createdAt<day||!active.has(e.post)))continue;
  const used=e.releases.reduce((s,r)=>s+r.log,0);
  const max=isFresh?e.remaining:Math.max(0,.20*e.original-used);
  eligible.push({e,isFresh,allowance:Math.min(e.remaining,max)});
 }
 // A single shared support multiplier for the interval, never multiplied separately into each cap.
 budget=Math.min(budget,support*eligible.reduce((s,x)=>s+x.allowance,0));
 for(const {e,isFresh,allowance} of eligible){
  const take=Math.min(allowance,budget,allowance*support);
  if(take>1e-12){e.remaining-=take;applied+=take;budget-=take;if(!isFresh)e.releases.push({at:now,log:take});}
 }
 if(applied>0)h.push({at:now,log:applied});
 return {price:cl(non*Math.exp(applied),floor,ceiling),status:"calculated",applied,support,requiredDemandGBP:required,components:{market,liquidity,risk,inactiveLog,nonEngagementLog:log(non/previous)},history:h,queue:entries.filter(e=>e.remaining>1e-12),deferred:entries.reduce((s,e)=>s+Math.max(0,e.remaining),0)};
}

function referenceTestsV4(){
 let n=0;const ok=(v,m)=>{if(!v)throw Error(m);n++};const day=86400000,now=40*day;
 const entry={id:"p1",post:"p",createdAt:now,original:Math.log1p(.05),remaining:Math.log1p(.05),releases:[]};
 const base={now,elapsedMs:300000,previous:.01,anchor24h:.01,route:"immediate",daysSinceLaunch:15,complete:true,halted:false,history:[],queue:[],freshEntries:[entry],activePosts:["p"],signedFlowGBP:0,bidDepthGBP:100,circulatingMarketGBP:1000,liquidityRatio:.25,freshLiquidity:true};
 const zero=referenceV4(base);ok(zero.applied===0&&zero.deferred>0,"no buying no engagement");
 const half=referenceV4({...base,signedFlowGBP:25});ok(Math.abs(half.applied-Math.log1p(.05)/2)<1e-10,"half demand");
 const noDepth=referenceV4({...base,signedFlowGBP:100,bidDepthGBP:0});ok(noDepth.applied===0,"no depth");
 const stale=referenceV4({...base,signedFlowGBP:100,freshLiquidity:false});ok(stale.applied===0,"stale depth");
 const cap=referenceV4({...base,signedFlowGBP:100});ok(cap.applied<=Math.log1p(.03)+1e-10,"hour cap");
 const repeated=referenceV4({...base,now:now+day,daysSinceLaunch:16,previous:cap.price,anchor24h:cap.price,history:cap.history,queue:cap.queue,freshEntries:[],signedFlowGBP:100});ok(repeated.applied<=.2*entry.original+1e-12,"deferred cap");
 const newLimit=referenceV4({...base,history:[{at:now-2*3600000,log:Math.log1p(.10)}],signedFlowGBP:100});ok(newLimit.applied===0,"new daily cap");
 const normal=referenceV4({...base,route:"30day",history:[{at:now-2*3600000,log:Math.log1p(.10)}],signedFlowGBP:100});ok(normal.applied>0,"standard daily budget");
 const missing=referenceV4({...base,complete:false});ok(missing.price===base.previous,"freeze missing");
 return n;
}
export {referenceV4,referenceTestsV4};
