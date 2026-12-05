import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordHash,verifyPassword,newToken,readToken,sessionCookie} from '../auth.mjs';
test('password hashes are salted and not equal to plaintext; verify correctly',async()=>{
 const p='Synthetic-test-passphrase-44',a=await passwordHash(p),b=await passwordHash(p);
 assert.notEqual(a,b);assert.ok(!a.includes(p));assert.equal(await verifyPassword(p,a),true);assert.equal(await verifyPassword('Different-test-passphrase-89',a),false);
});
test('HTTPS cookie is host-bound, secure, HttpOnly and SameSite Strict',()=>{
 const token=newToken(), header=sessionCookie(token,true);
 assert.match(header,/^__Host-maras_session=/);
 assert.match(header,/Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
 assert.equal(readToken(header,true),token);assert.equal(readToken(header,false),null);
});
