import assert from 'node:assert/strict';
import {createRegistrationDb} from './registration-db.mjs';

assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'portal_ci');
const config={host:process.env.PGHOST,port:Number(process.env.PGPORT),database:process.env.PGDATABASE,user:'portal_ci_registration',password:'fixture_registration_only',ciFixture:true};
const statement='select status,toegang from bito_portal_private.runtime_account_status($1::text,$2::text)';
const issuer='https://portal.example.invalid';
assert.throws(()=>createRegistrationDb({...config,user:'postgres'}));
assert.throws(()=>createRegistrationDb({...config,ciFixture:false}));
const db=createRegistrationDb(config);
try{
 await assert.rejects(()=>db.query('select * from public.objecten',[]));
 await assert.rejects(()=>db.query(statement,['https://crm.example.invalid','transport-test']));
 assert.deepEqual(await db.query(statement,[issuer,'transport-test']),{rows:[{status:'in_beoordeling',toegang:false}]});
 assert.deepEqual(await db.query(statement,[issuer,'transport-test']),{rows:[{status:'in_beoordeling',toegang:false}]});
 // Parameter binding: unusual subject stays data, never SQL.
 assert.deepEqual(await db.query(statement,[issuer,"test' ; --"]),{rows:[{status:'in_beoordeling',toegang:false}]});
 console.log('PASS: real dedicated database login, fixed parameterized query and response projection');
}finally{await db.close();}
