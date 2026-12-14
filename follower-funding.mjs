// Paper-only funding model; no actual donation, transfer, rewards redemption or payment. Caller must enforce reservation caps, approval and atomic ledger settlement.
const F={"targetPence":10000n,"stepPence":100n,"rewardPerPound":2n,"creatorTotal":100000n,"restrictedUnlocked":10000n,"longLocked":90000n,"publicSupply":100000n};
function fundingSnapshot(records,{launchApproved=false,cancelled=false}={}){
 const seen=new Set(),byOwner=new Map();let funded=0n;
 for(const r of records){if(!r.id||seen.has(r.id)||!r.owner||r.verified!==true||r.settled!==true||r.related||r.creatorFunded||r.reversed||r.suspect)continue;
 if(typeof r.pence!=="bigint"||r.pence<=0n||r.pence%F.stepPence!==0n)throw Error("Contributions must be whole paper pounds");
 seen.add(r.id);const accepted=r.pence<F.targetPence-funded?r.pence:F.targetPence-funded;
 if(accepted>0n){funded+=accepted;byOwner.set(r.owner,(byOwner.get(r.owner)||0n)+accepted);}
 }
 const ready=funded===F.targetPence,release=ready&&launchApproved&&!cancelled;
 const supporters=[...byOwner].map(([owner,pence])=>({owner,pence,pendingTokens:cancelled?0n:pence/F.stepPence*F.rewardPerPound,issuedTokens:release?pence/F.stepPence*F.rewardPerPound:0n,refundPence:cancelled?pence:0n}));
 const issued=supporters.reduce((s,r)=>s+r.issuedTokens,0n);
 return {fundedPence:funded,remainingPence:F.targetPence-funded,ready,release,status:cancelled?"refund-required":release?"allocated":ready?"funded-awaiting-market-approval":"funding",supporters,issuedTokens:issued,creatorRemaining:F.creatorTotal-issued,creatorRestrictedUnlocked:F.restrictedUnlocked-issued,creatorLongLocked:F.longLocked,initialPublic:F.publicSupply};
}
function fundingTests(){let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++};const r=(id,owner,pence)=>({id,owner,pence,verified:true,settled:true});let a=fundingSnapshot([r("a","1",5000n)]);ok(a.fundedPence===5000n&&a.issuedTokens===0n,"pending");ok(a.supporters[0].pendingTokens===100n,"reward");let b=fundingSnapshot([r("a","1",5000n),r("b","2",5000n)],{launchApproved:true});ok(b.issuedTokens===200n&&b.creatorRemaining===99800n&&b.creatorRestrictedUnlocked===9800n,"allocation");ok(b.creatorRemaining+b.issuedTokens===100000n,"conservation");ok(fundingSnapshot([r("a","1",10000n)]).status==="funded-awaiting-market-approval","approval");ok(fundingSnapshot([r("a","1",10000n)],{cancelled:true,launchApproved:true}).supporters[0].refundPence===10000n,"refund");ok(fundingSnapshot([r("a","1",5000n),r("a","1",5000n),{...r("b","2",5000n),creatorFunded:true}]).fundedPence===5000n,"duplicates and related");ok(fundingSnapshot([r("a","1",12000n)]).fundedPence===10000n,"cap");ok(fundingSnapshot([{...r("a","1",10000n),reversed:true}]).fundedPence===0n,"reversal");return n;}
export {F,fundingSnapshot,fundingTests};
