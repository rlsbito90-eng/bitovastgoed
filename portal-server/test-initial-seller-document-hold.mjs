import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runSellerProductionCommand} from './v3-production-seller-db.mjs';

test('seller document commands are denied before opening a database transaction',()=>{
 let called=0;
 const begin=()=>{called++;throw Error('Database must not be contacted')};
 for(const sql of [
  'select seller_v3_review.upload_intake_file($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::text,$7::text,$8::text,$9::bytea) as result',
  'select seller_v3_review.own_intake_files($1::text,$2::uuid,$3::text,$4::uuid) as result'
 ])assert.throws(()=>runSellerProductionCommand('seller',sql,[],begin),/production transport closed/);
 assert.equal(called,0);
});
