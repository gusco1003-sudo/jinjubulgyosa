/* Shared Jinju daily storage calculation. Source records are never rewritten. */
(function(root){
 'use strict';
 const list=v=>Array.isArray(v)?v.filter(Boolean):Object.values(v||{});
 const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 const next=d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 function delta(e){return e.type==='in'?Number(e.qty||0):e.method==='courier'||e.method==='box'?-Number(e.deductPlt||0):-Number(e.qty||0);}
 function excluded(p,day){return valid(p.storageExcludedFrom)&&valid(day)&&day>=p.storageExcludedFrom;}
 function equivalent(products,balances,day){
  let total=0;
  for(const p of products){const q=balances[p.id]||0,c=Number(p.boxesPerPallet);
   if(!Number.isSafeInteger(q)||q<0)throw Error(p.name+': 날짜별 박스 재고를 확인하세요.');
   if(excluded(p,day))continue;
   if(q&&(!Number.isSafeInteger(c)||c<=0))throw Error(p.name+': 1 PLT당 BOX 기준을 입력하세요.');
   if(q)total+=q/c;
  }
  // Round only after combining mixed pallets. Avoid binary noise at integers.
  return {equivalent:total,pallets:Math.ceil(total-1e-9)};
 }
 function rules(data){
  const result=list(data.storagePalletRules);
  for(const r of result)if(!valid(r.from)||!Number.isSafeInteger(r.qty)||r.qty<0||r.qty>1000000||(r.mode!=='fixed'&&r.mode!=='follow')||(r.mode==='fixed'&&(!valid(r.to)||r.to<r.from))||(r.mode==='follow'&&(!Number.isSafeInteger(r.basePallets)||r.basePallets<0)))throw Error('보관 수량 수정 기준을 확인하세요.');
  return result.sort((a,b)=>a.from.localeCompare(b.from));
 }
 function setRule(data,input,today){
  if(!valid(today)||!valid(input.from)||input.from>today)throw Error('적용 시작일은 오늘까지의 날짜로 입력하세요.');
  const qty=Number(input.qty),mode=input.mode;
  if(String(input.qty).trim()===''||!Number.isSafeInteger(qty)||qty<0||qty>1000000)throw Error('보관 수량은 0 이상의 정수로 입력하세요.');
  if(mode!=='fixed'&&mode!=='follow')throw Error('적용 방식을 선택하세요.');
  if(mode==='fixed'&&(!valid(input.to)||input.to<input.from||input.to>today))throw Error('종료일은 시작일 이후, 오늘까지로 입력하세요.');
  const next=JSON.parse(JSON.stringify(data)),existing=rules(data),record={id:input.id,from:input.from,mode,qty,createdAt:Date.now()};
  if(mode==='fixed')record.to=input.to;
  else {
   const raw=calculate({...data,storagePalletRules:[]},input.from,input.from,input.from).days[0];
   if(!raw)throw Error('해당 날짜의 재고 기준이 없습니다.');
   record.basePallets=raw.qty;
  }
  const same=r=>r.from===record.from&&r.mode===record.mode&&(mode==='follow'||r.to===record.to);
  if(existing.some(r=>!same(r)&&r.mode==='fixed'&&mode==='fixed'&&r.from<=record.to&&record.from<=r.to))throw Error('이미 등록된 기간과 겹칩니다. 같은 시작일·종료일로 수정하세요.');
  next.storagePalletRuleHistory=[...list(next.storagePalletRuleHistory),...existing.filter(same)];
  next.storagePalletRules=[...existing.filter(r=>!same(r)),record];rules(next);
  calculate(next,input.from,today,today);
  return next;
 }
 function calculate(data,from,to,asOf){
  if(!valid(from)||!valid(to)||!valid(asOf))throw Error('정산 날짜를 확인하세요.');
  to=to<asOf?to:asOf;
  const adjustments=rules(data);
  const events=list(data.events),inv=data.productStock,products=list(inv?.products),hasProducts=!!inv&&valid(inv.baselineDate)&&valid(inv.deductionStartDate);
  const startCandidates=events.filter(e=>valid(e.date)).map(e=>e.date);
  if(hasProducts)startCandidates.push(inv.baselineDate);
  const start=startCandidates.sort()[0];
  if(!start||from>to||start>to)return {total:0,plDays:0,segments:[],days:[],current:0,products:[]};
  const ins={},outs={},changes={},balances={};
  for(const e of events){if(!valid(e.date))continue;const n=delta(e);if(!Number.isFinite(n))throw Error('파렛트 입출고 수량을 확인하세요.');const dest=n>0?ins:outs;dest[e.date]=(dest[e.date]||0)+n;}
  if(hasProducts){
   for(const p of products){if(!p.id||Object.hasOwn(balances,p.id))throw Error('제품 식별자를 확인하세요.');balances[p.id]=Number(p.opening||0);}
   function add(date,id,q){if(!valid(date)||!Object.hasOwn(balances,id)||!Number.isSafeInteger(q))throw Error('제품별 재고 이력을 확인하세요.');if(date<inv.deductionStartDate)return;const d=changes[date]||(changes[date]={});d[id]=(d[id]||0)+q;}
   for(const m of list(inv.movements))add(m.date,m.productId,Number(m.quantity));
   for(const e of events)for(const l of list(e.stockLines))add(e.date,l.productId,-Number(l.quantity));
  }
  const days=[],segments=[];let ledger=0,current=0,rate=Number(data.settings?.storageFee??900),finalEquivalent=0;
  if(!Number.isFinite(rate)||rate<0)throw Error('보관료 단가를 확인하세요.');
  for(let day=start;day<=to;day=next(day)){
   ledger=Math.max(0,ledger+(ins[day]||0));const legacy=ledger;ledger=Math.max(0,ledger+(outs[day]||0));
   if(hasProducts&&day>=inv.deductionStartDate)for(const [id,q] of Object.entries(changes[day]||{}))balances[id]+=q;
   if(day<from)continue;
   let qty=legacy,basis='ledger';current=ledger;
   if(hasProducts&&day>=inv.deductionStartDate){
    let r;
    try{r=equivalent(products,balances,day);}
    catch(error){throw Error(day+' · '+error.message);}
    qty=r.pallets;current=r.pallets;finalEquivalent=r.equivalent;basis='boxes';
   }
   const rawQty=qty,adjustment=adjustments.filter(r=>r.from<=day&&(r.mode==='follow'||day<=r.to)).at(-1);
   if(adjustment){qty=adjustment.mode==='fixed'?adjustment.qty:Math.max(0,rawQty+adjustment.qty-adjustment.basePallets);current=qty;basis=adjustment.mode==='fixed'?'fixed':'follow';}
   const row={date:day,qty,rawQty,legacy,rate,amount:qty*rate,basis};days.push(row);
   const last=segments[segments.length-1];
   if(last&&last.balance===qty&&last.basis===basis){last.end=day;last.days++;last.fee+=row.amount;}
   else segments.push({start:day,end:day,balance:qty,days:1,fee:row.amount,rate,basis});
  }
  return {total:days.reduce((n,d)=>n+d.amount,0),plDays:days.reduce((n,d)=>n+d.qty,0),segments,days,current,equivalent:finalEquivalent,effectiveDate:hasProducts?inv.deductionStartDate:null,products:products.map(p=>({...p,balance:balances[p.id]}))};
 }
 const api={calculate,equivalent,excluded,setRule};if(typeof module==='object'&&module.exports)module.exports=api;else root.JinjuPalletCore=api;
})(typeof window==='object'?window:globalThis);
