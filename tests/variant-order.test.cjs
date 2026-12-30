const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

test('editor keeps entered SKU order through filtering, edits and reopening',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'../static',file),'utf8');
 assert.doesNotMatch(read('index.html'),/id="variant-sort"/);
 const controls=new Map(), state={};
 function $(key){
  assert.notEqual(key,'#variant-sort');
  if(!controls.has(key))controls.set(key,{options:[{}],classList:{toggle(){}}});
  return controls.get(key);
 }
 const context={state,$,$$:()=>[],structuredClone,document:{},ProductAccess:{canEdit:true,apply(){}}};
 vm.runInNewContext(read('variant-tools.js'),context);
 const tools=context.VariantTools;
 let rows;
 function open(product){
  state.draft=product;
  rows=product.variants.map((v,row)=>({dataset:{row},contains:()=>false,cells:[],classList:{toggle(){}},querySelector:()=>null,querySelectorAll:()=>[]}));
  $('#variants-body').querySelectorAll=()=>rows;
  tools.begin(product);
  tools.capture();
 }
 const visible=()=>rows.filter(r=>!r.hidden).map(r=>state.draft.variants[r.dataset.row].sku);
 open({variants:[{name:'B款',sku:'Z',pack_qty:90},{name:'A款',sku:'A',pack_qty:18},{name:'B款',sku:'M',pack_qty:18}]});
 assert.deepEqual(visible(),['Z','A','M']);
 $('#variant-search').value='B款';
 tools.render();
 assert.deepEqual(visible(),['Z','M']);
 $('#variant-search').value='';
 state.draft.variants[1].sku='X';
 $('#variant-changed-only').checked=true;
 tools.render();
 assert.deepEqual(visible(),['X']);
 $('#variant-changed-only').checked=false;
 tools.render();
 assert.deepEqual(visible(),['Z','X','M']);
 open(JSON.parse(JSON.stringify(state.draft)));
 assert.deepEqual(visible(),['Z','X','M']);
});
