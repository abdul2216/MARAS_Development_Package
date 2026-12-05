import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,addRequest,transition,counts} from '../public/model.mjs';
const fields={property:'n01',unit:'A-01',title:'تجربة بلاغ',description:'هذا وصف توضيحي للبلاغ',category:'hvac',priority:'NORMAL',key:'example-key'};
test('new request defaults to NEW and adds history',()=>{
 const s=seed();const n=addRequest(s,fields);assert.equal(n[0].status,'NEW');assert.equal(n[0].id,106);assert.equal(n[0].history.length,1);assert.equal(s.length,5);
});
test('same key is idempotent in the demo',()=>{const n=addRequest(seed(),fields);assert.equal(addRequest(n,fields),n)});
test('reject unit mismatches and direct danger',()=>{assert.throws(()=>addRequest(seed(),{...fields,unit:'B-01'}));assert.throws(()=>addRequest(seed(),{...fields,danger:true}))});
test('validate title and choice keys',()=>{assert.throws(()=>addRequest(seed(),{...fields,category:'__proto__'}));assert.throws(()=>addRequest(seed(),{...fields,title:'a'}))});
test('block completion jump, require approval before scheduling',()=>{assert.throws(()=>transition(seed(),105,'COMPLETED'));const s=transition(transition(seed(),104,'QUOTE_PENDING'),104,'APPROVAL_PENDING');assert.throws(()=>transition(s,104,'SCHEDULED'));assert.equal(transition(s,104,'SCHEDULED',{approved:true}).find(r=>r.id===104).approved,true)});
test('receive report before closure and record transitions',()=>{assert.throws(()=>transition(seed(),103,'AWAITING_ACCEPTANCE'));const s=transition(seed(),103,'AWAITING_ACCEPTANCE',{report:'تم الفحص التجريبي'});assert.throws(()=>transition(s,103,'COMPLETED'));const r=transition(s,103,'COMPLETED',{accepted:true}).find(r=>r.id===103);assert.equal(r.status,'COMPLETED');assert.equal(r.history.length,3)});
test('require reason for rejection and preserve original seed',()=>{const s=seed();assert.throws(()=>transition(s,104,'REJECTED'));const n=transition(s,104,'REJECTED',{reason:'خارج نطاق المحاكاة'});assert.equal(counts(n).closed,2);assert.equal(counts(s).closed,1)});
test('approval and customer acceptance require explicit boolean confirmation',()=>{
 const s=transition(transition(seed(),104,'QUOTE_PENDING'),104,'APPROVAL_PENDING');
 assert.throws(()=>transition(s,104,'SCHEDULED',{approved:'no'}));
 assert.throws(()=>transition(seed(),102,'COMPLETED',{accepted:'no'}));
});
test('rework archives the old report and requires a fresh report to close',()=>{
 const old=transition(seed(),103,'AWAITING_ACCEPTANCE',{report:'تقرير الإنجاز الأول'});
 const again=transition(old,103,'IN_PROGRESS');
 assert.equal(again.find(r=>r.id===103).report,'');
 assert.ok(again.find(r=>r.id===103).history.some(e=>e.report==='تقرير الإنجاز الأول'));
 assert.throws(()=>transition(again,103,'COMPLETED',{accepted:true}));
 const renewed=transition(again,103,'AWAITING_ACCEPTANCE',{report:'تقرير الإنجاز الجديد'});
 assert.equal(transition(renewed,103,'COMPLETED',{accepted:true}).find(r=>r.id===103).report,'تقرير الإنجاز الجديد');
});
test('server-destined demo rules cap report length and rejection reason',()=>{
 assert.throws(()=>transition(seed(),103,'AWAITING_ACCEPTANCE',{report:'ع'.repeat(401)}));
 assert.throws(()=>transition(seed(),104,'REJECTED',{reason:'ع'.repeat(151)}));
});
