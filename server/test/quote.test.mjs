import {test} from 'node:test';
import assert from 'node:assert/strict';
import {minorSar} from '../quotes.mjs';
test('SAR conversions are integer-exact and accept common Arabic inputs',()=>{
 for(const [input,want] of [['10.29',1029],['١٢٫٣٤',1234],['۰.۵',50],['0',0],['1000000',100000000]])assert.equal(minorSar(input),want);
});
test('invalid or excessive amounts never map to a number',()=>{
 for(const v of ['-1','0.001','1e4','',100,{},'1000000.01','9,000'])assert.equal(minorSar(v),null);
});
