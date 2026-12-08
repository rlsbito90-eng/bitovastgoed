import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Explicit source spans, reviewed against pinned Git blob identities.
// Do not auto-extract arbitrary SQL or run this output against a CRM.
// The review retains NOLOGIN fixture role names to preserve provenance.
const sources=[
  [
    "assert-fresh-followup-rights.sql",
    "c555099322b64fe472f9b039a80b46c9dc02418a",
    [
      [
        6,
        25
      ],
      [
        45,
        46
      ]
    ]
  ],
  [
    "assert-fresh-action-rights.sql",
    "0ab95a6779e82c30e6bb1af57305ce3416bc5435",
    [
      [
        6,
        59
      ],
      [
        67,
        76
      ],
      [
        142,
        158
      ]
    ]
  ],
  [
    "assert-fresh-read-terms-rights.sql",
    "1ab237ca0b438fd19acba76906c1ef21626baf14",
    [
      [
        7,
        54
      ]
    ]
  ],
  [
    "assert-fresh-brochure-rights.sql",
    "6e79f37e4672b508e927c43fe844f961799bad87",
    [
      [
        2,
        37
      ]
    ]
  ],
  [
    "assert-fresh-publication-rights.sql",
    "70845ecd08b60f4e035791b36fde2cbc04571f37",
    [
      [
        2,
        63
      ]
    ]
  ],
  [
    "assert-fresh-support-rights.sql",
    "985fb5d98bf4905df4420c88ec9ea684e6da66a0",
    [
      [
        2,
        42
      ]
    ]
  ],
  [
    "assert-fresh-history-rights.sql",
    "3afa0590eef9ca65d96a06e91b2bcd9c360f1fac",
    [
      [
        2,
        52
      ]
    ]
  ],
  [
    "assert-fresh-account-rights.sql",
    "2928d50b3cb228e5e476a49dd519a5e1abd775b5",
    [
      [
        2,
        66
      ],
      [
        91,
        114
      ],
      [
        300,
        313
      ]
    ]
  ],
  [
    "assert-fresh-legal-admin-rights.sql",
    "070cab0e6789a5300fc7fb06016c1f5e0e86e54d",
    [
      [
        3,
        39
      ]
    ]
  ],
  [
    "assert-fresh-mandate-rights.sql",
    "aa837dc08403c6fff61a79e3d3975f272a1fa38f",
    [
      [
        2,
        105
      ]
    ]
  ],
  [
    "assert-fresh-media-rights.sql",
    "7e2da900389afeabfaa1f5776670941b98838ac0",
    [
      [
        2,
        47
      ]
    ]
  ],
  [
    "assert-fresh-workspace-rights.sql",
    "b88b92957f513459a4db0bf86510796a57512d06",
    [
      [
        2,
        13
      ]
    ]
  ]
];
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'docs/portal/tests'),out=resolve(root,'portal-ci-artifacts/v1-release');
const sha=s=>createHash('sha256').update(s).digest('hex');
const entries=[],parts=[];
for(const [name,blob,ranges] of sources){
 const input=await readFile(resolve(base,name));
 const gitBlob=createHash('sha1').update('blob '+input.length+'\0').update(input).digest('hex');
 if(gitBlob!==blob)throw Error('ACL source changed; re-review exact spans: '+name);
 const lines=input.toString('utf8').split('\n');
 const selected=(n)=>ranges.some(([a,b])=>n>=a&&n<=b);
 const ddl=/^(create role|create policy|grant |revoke |alter function|alter table|create function)/i;
 if(lines.some((l,i)=>ddl.test(l)&&!selected(i+1)))throw Error('Unclassified ACL statement: '+name);
 let body=ranges.map(([a,b])=>lines.slice(a-1,b).join('\n')).join('\n');
 if(/^(?:insert |update |delete |select |set local role|reset role|\\|truncate |drop )/im.test(body)||/00000000-0000-4000-8000-|fresh-guard-fixture|abcdefghijklmnopqrst\.supabase\.co/.test(body))throw Error('Fixture command in ACL extract: '+name);
 // Existing CRM RLS is a prerequisite, not a change to the live CRM.
 body=body.replace(/^alter table public\.taken enable row level security;$/m,'-- REQUIRE existing RLS on public.taken; no CRM alteration in review.');
 parts.push('-- '+name+' / '+blob+'\n'+body.trimEnd());
 entries.push({name,gitBlob,ranges,sha256:sha(body)});
}
const transport=await readFile(resolve(base,'install-fresh-closed-transport.sql'),'utf8');
if(!transport.includes("current_database()<>'portal_ci'")||!transport.includes('create role bito_portal_account_admin nologin')||/^\s*(insert |update |delete |select |set local role|truncate |drop )/im.test(transport))throw Error('Unexpected closed transport source');
const review='-- REVIEW ONLY: not a production migration. Fixture names and temporary grants require reconciliation.\n-- Do not remove the stop or run this file against CRM.\n\\quit\n\n'+parts.join('\n\n')+'\n\n-- Separate closed transport source (contains disposable guard)\n'+transport;
await mkdir(out,{recursive:true});
await writeFile(resolve(out,'fresh-acl-review.sql'),review);
await writeFile(resolve(out,'fresh-acl-manifest.json'),JSON.stringify({format:1,releaseApproved:false,kind:'review-only',sourceFiles:entries,transportSha256:sha(transport),reviewSha256:sha(review),limitations:['Fixture names retained','No production execution','Requires independent clean-install and owner/policy review']},null,2)+'\n');
console.log('PASS: explicit ACL-only source extraction, '+entries.length+' pinned files; no production install authorization');

// Internal input to the disposable rollback rehearsal, never a production runner.
export {parts,transport};
