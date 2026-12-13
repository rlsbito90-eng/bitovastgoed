# Runtime integration delta — restricted executor compatibility

Baseline bed67cd14d2703894e5f9659119674605c5d4600. Review-only, no production DDL.

Production read-only inspection: runtime_internal_publication body 5979af0910904e6cb41071f2f0618404; runtime_v1_action body aed1c336850437f9b08904f48e86d7e2; lock_current_release body 7af0e23c342237ca657c0dd1fda00363. Existing action executor may call lock_current_release, owned by the limited release locker; it has no direct table-level UPDATE on publications. Retain the existing lock helper, rather than adding direct UPDATE or upgrading a shared row lock. Acquire the new fail-fast gate before outer wrapper locks, and enforce typed checks before returning an existing bid receipt. Test repeat submission after withdrawal as well as a fresh request.

The real publication and action executors lack effective access to several protected role/evidence/profile source tables. Do not repair by granting broad access or using postgres as an exposed definer. A narrowly scoped internal evaluator with reviewed column permissions, RLS and exact command context is still required. Also audit ordinary CRM source writes, session/auth invalidation, grant changes, legacy read/status, interest and media routes; no general source triggers or rights have been deployed. Wrapper static review is not a full execution test.
