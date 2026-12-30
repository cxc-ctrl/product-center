const assert=require('node:assert/strict');
const {quantityFromName:q}=require('../static/editor-fields.js');
for(const [s,n] of [['金羊纳福-100个',100],['新中式系列2款混合-共400个',400],['5×5cm-48贴',48],['27x7cm',null],['2款混合',null],['1-130各1个',null],['2包50贴',null],['５００个',500]])assert.equal(q(s),n,s);
