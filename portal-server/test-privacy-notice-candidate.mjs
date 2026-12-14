import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('privacy candidate body, SQL pin and UI scope match',()=>{
 const s=read('../src/lib/portal/privacyNoticeCandidate.ts');
 const m=s.match(/export const PRIVACY_NOTICE_CANDIDATE=(.*);\n/);assert.ok(m);const body=JSON.parse(m[1]);
 const hash=createHash('sha256').update(body,'utf8').digest('hex');assert.ok(s.includes(hash));assert.ok(body.length>1000&&body.length<=12000&&!/[\[\]{}]/.test(body));
 const sql=read('../scripts/portal/review-typed-privacy-document-session.sql');assert.ok(sql.includes("WHEN 'privacy_notice_nl' THEN '"+hash+"'"));assert.ok(sql.includes("k IN ('platform_nda_nl','terms_of_use_nl','privacy_notice_nl')"));
 assert.ok(!/\b(?:GRANT|REVOKE|DROP|ALTER ROLE|COMMIT)\b/i.test(sql.replace(/^--.*$/gm,'')));
 const ui=read('../src/components/portal/ConnectTemplateAdmin.tsx');assert.ok(ui.includes("key==='privacy_notice_nl'&&text===PRIVACY_NOTICE_CANDIDATE"));assert.ok(ui.includes("setText(PRIVACY_NOTICE_CANDIDATE)"));
 const config=JSON.parse(read('../vercel.json'));assert.equal(config.git.deploymentEnabled['review/connect-legal-evidence-20261210'],false);assert.deepEqual(config.regions,['fra1']);
});
