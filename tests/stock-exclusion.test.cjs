const fs=require('fs'),assert=require('assert/strict'),vm=require('vm');
const E=require('../stock-edit-core'),P=require('../pallet-stock-core'),S=require('../product-stock-core');
const d={settings:{storageFee:900},events:[],costs:[],productStock:{baselineDate:'2026-12-01',deductionStartDate:'2026-12-02',products:[{id:'a',name:'정상',opening:10,boxesPerPallet:10},{id:'b',name:'쌍대',opening:0,boxesPerPallet:0}],movements:[]}};
assert.throws(()=>E.setQuantity(d,'b',9,'2026-12-09','change'),/BOX 기준/);
const n=E.setQuantity(d,'b',9,'2026-12-09','change',{capacity:9,excludeStorage:true});
assert.equal(S.balances(n).find(p=>p.id==='b').balance,9);assert.equal(P.calculate(n,'2026-12-09','2026-12-09','2026-12-09').current,1);
assert.deepEqual(P.calculate(n,'2026-12-02','2026-12-08','2026-12-09').days,P.calculate(d,'2026-12-02','2026-12-08','2026-12-09').days);
assert.equal(d.productStock.products[1].boxesPerPallet,0);assert.equal(d.productStock.movements.length,0);
const billed=E.setQuantity(d,'b',9,'2026-12-09','change',{capacity:9});assert.equal(P.calculate(billed,'2026-12-09','2026-12-09','2026-12-09').current,2);
const future=structuredClone(n);future.events.push({id:'ship',date:'2026-12-10',type:'out',method:'box',count:3,stockLines:[{productId:'b',quantity:3}]});assert.equal(S.balances(future)[1].balance,6);assert.equal(P.calculate(future,'2026-12-10','2026-12-10','2026-12-10').current,1);
const started=structuredClone(n);started.productStock.products[1].opening=9;started.productStock.movements=[];assert.equal(P.calculate(started,'2026-12-08','2026-12-08','2026-12-09').current,2);assert.equal(P.calculate(started,'2026-12-09','2026-12-09','2026-12-09').current,1);

