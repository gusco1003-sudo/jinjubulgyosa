/* Read-only audit: legacy pallet movements versus reconstructed daily box stock. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const init=()=>{
 let allowed=false,saving=false;
 const nav=document.querySelector('nav'),tab=document.createElement('button');tab.type='button';tab.className='tab-btn py-2 px-1 whitespace-nowrap';tab.dataset.tab='pallets';tab.textContent='보관 파렛트';tab.onclick=()=>switchTab('pallets');nav.appendChild(tab);
 const panel=document.createElement('section');panel.id='tab-pallets';panel.className='tab-panel hidden';panel.innerHTML=`<div class="card p-4 mb-6"><h2 class="text-lg font-bold">보관 파렛트 자동 계산</h2><p class="hint">품목별 남은 BOX ÷ 등록된 1 PLT당 BOX를 모두 더하고, 마지막에 한 번 올림합니다. 혼적 잔량을 합산하며 상품을 출고하면 당일 보관료에도 반영됩니다.</p><p id="palletRule" class="hint"></p><div id="palletSummary" class="product-stock-stats"></div><div style="overflow:auto"><table style="width:100%"><thead><tr><th>제품</th><th>현재 BOX</th><th>1 PLT당 BOX</th><th>환산 PLT</th></tr></thead><tbody id="palletProducts"></tbody></table></div></div><div class="card p-4 mb-6"><h2 class="text-lg font-bold">보관 수량 수정</h2><p class="hint">기간을 지정하면 해당 기간 보관료에 입력 수량을 적용합니다. 이후 자동 증감을 선택하면 입력 수량을 기준으로 기존 박스 환산 수량의 증감이 계속 반영됩니다. BOX 재고와 입출고 내역은 유지됩니다.</p><div id="palletAdjustmentControls" hidden><div class="stock-adjustment"><label>적용 시작일<input id="palletAdjustFrom" type="date"></label><label>적용 방식<select id="palletAdjustMode"><option value="fixed">지정 기간 수량 고정</option><option value="follow">시작일부터 이후 자동 증감</option></select></label><label id="palletAdjustEndLabel">적용 종료일<input id="palletAdjustTo" type="date"></label><label>보관 파렛트 수<input id="palletAdjustQty" type="number" min="0" max="1000000" step="1"></label><button id="palletAdjustSave" type="button" class="btn-primary">보관 수량 저장</button></div></div><p id="palletAdjustmentAccess" class="hint">보관 수량 수정은 관리자 화면에서 가능합니다.</p><p id="palletAdjustmentMessage" role="status"></p><div style="overflow:auto"><table style="width:100%"><thead><tr><th>적용 기간</th><th>보관 수량</th><th>계산 방식</th></tr></thead><tbody id="palletAdjustmentRows"></tbody></table></div></div><div class="card p-4"><h2 class="text-lg font-bold">과거 보관료 재계산</h2><label>조회 월 <input id="palletMonth" type="month"></label><p id="palletMonthSummary" role="status"></p><p class="hint">원장 PLT는 기존 입출고 기록만으로 계산한 값입니다. 재계산 PLT는 해당 날짜의 입출고를 모두 반영한 박스 잔량 기준입니다. 제품 재고 기준일 이전은 원장을 유지합니다. 지정한 기간은 수정 수량을 적용하며 자동 증감 기준 이후에는 기존 환산 수량의 변화를 반영합니다.</p><div style="overflow:auto;max-height:600px"><table style="width:100%"><thead><tr><th>날짜</th><th>원장 PLT</th><th>재계산 PLT</th><th>보관료</th><th>차액</th></tr></thead><tbody id="palletDays"></tbody></table></div><p id="palletError" role="alert"></p></div>`;
 nav.parentElement.appendChild(panel);$('palletMonth').value=todayStr().slice(0,7);$('palletMonth').max=todayStr().slice(0,7);
 $('palletAdjustFrom').value=$('palletAdjustTo').value=todayStr();
 $('palletAdjustFrom').max=$('palletAdjustTo').max=todayStr();
 $('palletAdjustMode').onchange=()=>{$('palletAdjustEndLabel').hidden=$('palletAdjustMode').value==='follow';};
 $('palletAdjustSave').onclick=async()=>{
  if(!allowed||saving||!window.JinjuStockSync.ready())return;
  try{
   const next=JinjuPalletCore.setRule(state,{from:$('palletAdjustFrom').value,to:$('palletAdjustTo').value,qty:$('palletAdjustQty').value,mode:$('palletAdjustMode').value,id:crypto.randomUUID()},todayStr());
   saving=true;render();await window.JinjuStockSync.commit(next);
   $('palletAdjustmentMessage').textContent='서버에 저장했습니다. 보관 수량과 보관료에 반영되었습니다.';
  }catch(e){$('palletAdjustmentMessage').textContent=e.message;}
  finally{saving=false;renderAll();}
 };
 async function access(){if(typeof portalBridge==='undefined')return;try{const session=await portalBridge.session;allowed=session.key==='jinjubulgyosa'&&session.writable===true;render();}catch{}}access();
 function render(){
  $('palletAdjustmentControls').hidden=!allowed;$('palletAdjustmentAccess').hidden=allowed;
  for(const el of $('palletAdjustmentControls').querySelectorAll('input,select,button'))el.disabled=!allowed||saving||!window.JinjuStockSync?.ready();
  const adjustments=JinjuStockCore.list(state.storagePalletRules).sort((a,b)=>a.from.localeCompare(b.from));
  $('palletAdjustmentRows').innerHTML=adjustments.map(r=>`<tr><td>${esc(r.from)} ~ ${r.mode==='fixed'?esc(r.to):'이후'}</td><td>${r.qty} PLT</td><td>${r.mode==='fixed'?'기간 고정':'기준일 이후 자동 증감'}</td></tr>`).join('')||'<tr><td colspan="3">등록된 수량 수정이 없습니다.</td></tr>';
  if(!state.productStock)return;
  const now=todayStr(),month=$('palletMonth').value||now.slice(0,7);
  try{
   const current=JinjuPalletCore.calculate(state,now,now,now);
   $('palletRule').textContent=`${current.effectiveDate}부터 제품 이력으로 재계산 · 이전 날짜는 기존 원장 유지 · 등록된 박스 적재 기준을 사용한 혼적 환산 수량`;
   $('palletSummary').innerHTML=`<div>현재 보관<strong>${current.current} PLT</strong></div><div>품목별 환산 합계<strong>${current.equivalent.toFixed(3)} PLT</strong></div><div>현재 잔량 기준 1일 보관료<strong>${won(current.current*state.settings.storageFee)}</strong></div>`;
   $('palletProducts').innerHTML=current.products.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.balance}</td><td>${p.boxesPerPallet||'—'}</td><td>${JinjuPalletCore.excluded(p,now)?'보관료 제외':p.balance?(p.balance/p.boxesPerPallet).toFixed(3):'0.000'}</td></tr>`).join('');
  }catch(e){
   $('palletRule').textContent=e.message;
   $('palletSummary').textContent='현재 재고 확인 필요';
   $('palletProducts').replaceChildren();
  }
  try{
   const end=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).toISOString().slice(0,10),r=JinjuPalletCore.calculate(state,month+'-01',end,now),old=r.days.reduce((n,d)=>n+d.legacy*d.rate,0);
   $('palletMonthSummary').textContent=`${month} 오늘까지 · 기존 ${won(old)} → 재계산 ${won(r.total)} · 차액 ${won(r.total-old)} (부가세 별도)`;
   $('palletDays').innerHTML=r.days.map(d=>`<tr><td>${d.date}</td><td>${d.legacy}</td><td>${d.qty}${d.basis==='ledger'?' (원장)':d.basis==='fixed'?' (지정 수량)':d.basis==='follow'?' (기준 반영)':''}</td><td>${won(d.amount)}</td><td>${won(d.amount-d.legacy*d.rate)}</td></tr>`).join('')||'<tr><td colspan="5">조회할 보관 기록이 없습니다.</td></tr>';
   $('palletError').textContent='';
  }catch(e){
   $('palletMonthSummary').textContent='선택한 월의 보관료 확인 필요';
   $('palletDays').replaceChildren();
   $('palletError').textContent=e.message;
  }
 }
 $('palletMonth').onchange=render;const base=renderAll;renderAll=function(){base();render();};render();
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
