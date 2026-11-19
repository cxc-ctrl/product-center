const {test}=require('node:test');
const assert=require('node:assert/strict');
const Fields=require('../static/editor-fields.js');
const Batch=require('../static/batch-model.js');
function fixture(){
 const batch_config={name:'测试商品',count:2,prefix1:'TEST',prefix2:'SKU',initials:'CS',quantities:[100,500],unit:'贴',size:'6x4cm',row_defaults:{price:8.8}};
 return {name:'测试商品',batch_config,variants:Batch.generate(batch_config).map(v=>({...v,material:'铜版纸不干胶'}))};
}
test('selected price and material change only selected rows, including first row; survive regeneration',()=>{
 const p=fixture(),before=structuredClone(p),chosen=[p.variants[0],p.variants[2]];
 Fields.applySelected(p,chosen,{price:'32.88',material:'PP合成纸'});
 assert.deepEqual(p.batch_config,before.batch_config);
 assert.deepEqual(p.variants[1],before.variants[1]);assert.deepEqual(p.variants[3],before.variants[3]);
 const regenerated=Batch.generate(p.batch_config,JSON.parse(JSON.stringify(p.variants)));
 for(const i of [0,2]){assert.equal(regenerated[i].price,32.88);assert.equal(regenerated[i].material,'PP合成纸');}
 for(const i of [1,3])assert.equal(regenerated[i].price,8.8);
});
test('blank fields preserve values, zero price accepted, invalid changes are atomic',()=>{
 const p=fixture();Fields.applySelected(p,[p.variants[1]],{price:'',material:'PP合成纸'});
 assert.equal(p.variants[1].price,8.8);
 Fields.applySelected(p,[p.variants[1]],{price:'0',material:''});assert.equal(p.variants[1].price,0);assert.equal(p.variants[1].material,'PP合成纸');
 const before=structuredClone(p);
 for(const price of [-1,'NaN',Infinity,100000001])assert.throws(()=>Fields.applySelected(p,[p.variants[0]],{price,material:'其他材质'}));
 assert.deepEqual(p,before);assert.equal(Fields.applySelected(p,[p.variants[1]],{price:'',material:''}),false);
 assert.throws(()=>Fields.applySelected(p,[{}],{price:1}));assert.deepEqual(p,before);
});
