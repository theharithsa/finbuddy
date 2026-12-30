# FinBuddy foundation continuation

Release control resolves the [pinned Android API source](../../api/android-source.lock.json) before computing or verifying the API digest. The public site build checks the same revision's page, policy and media before packaging. Use staged acceptance whenever the pin changes.

[Android launch #290](https://github.com/theharithsa/finbuddy/issues/290) checks the homepage, install guide and Android landing page on both publication targets. The pinned revision changes only the Android HTML, CSS and privacy title. The public site tests cover fallback sign-in links in all three page bodies. Verify all other checksums against the preceding lock before promotion.

Reviewed cb8d68b for [#271](https://github.com/theharithsa/finbuddy/issues/271). Issue #271 adds a PR skill check. The initial release-foundation job lacked the merge base. Both callers of scripts/check.sh now fetch history. Verify that a continuation-only site patch fails and that a complete multi-service patch passes. Review the actual instructions manually before merge.

Current architecture correction, [#184](https://github.com/theharithsa/finbuddy/issues/184), supersedes the two-project plan below. Both branches deploy to `finbuddy-2025`, Hosting targets `prod` and `preprod`, with `prod/data` and `preprod/data` roots and environment-bound backend/token/receipt paths. FinVision is explicitly preserved. Follow [consolidation](../../docs/firebase-consolidation.md) and current issue evidence; historical deployments below are not acceptance of this migration. The owner authorised the configured India CS MCP credential for the production ingest secret; do not treat a new credential as a prerequisite.


The [#172 release-control implementation](https://github.com/theharithsa/finbuddy/issues/172) adds typed source/artifact/acceptance validation and negative tests. Seven release-control regression scenarios passed locally, including rejection of missing, failed, stale, rerun, wrong-source/tree/project/actor and fork/workflow evidence. Source is typechecked through `tsconfig.release.json`; provider/environment controls and integrated live results are recorded in #172/#174. The GitHub preprod ruleset is `Pre-production branch protection` (ID `27697533`); both branch policies retain zero independent reviewers. Re-read effective rules before acting.

The 20 November recovery rehearsal found that explicit Cloud Run rollback allocations persisted after the next Functions deployment. The API revision check stopped that run before synthetic acceptance. Deployment now checks backend source/identity, explicitly selects the exact revision for 100% traffic and verifies its allocation before Hosting cutover. Provider snapshots distinguish deployed revisions from serving traffic; use those allocations when selecting a recovery target. Rehearsal evidence and any remaining release gates stay in #174.

Inspected `22fdc36bf8e6f7aa2f2a31f9b394dcb04575b115` on 10 November 2026. FinBuddy adopted App Launchpad v1.9.0 at `f04c042a9e000f606982863518fa7bb9cfbb7d85`. The application tag and template version are tracked separately.

- Run `sh scripts/check.sh` locally and in CI. On Windows, put Git Bash on PATH for the shell entrypoint test. The [merged foundation run](https://github.com/theharithsa/finbuddy/actions/runs/42706196096) passed.
- FinBuddy's active branch ruleset is `Main-Branch-Protection` (ID `11722952` as observed). Re-read provider state before acting. Use the [repository ruleset procedure](../../docs/repository-ruleset.md) only for an authorized settings change.
- Generate actual new services with `scripts/add_service_skill.py`. Fill the resulting contracts, tests and continuation using observed source. Foundation validation covers structure and cross-references. Service owners verify semantic accuracy and runtime claims.
- Keep template provenance in `project.json` and use [the evidence schema](../../schemas/evidence.schema.json) for checked, merged, deployed and verified observations.

On 12 November 2026, FinBuddy adopted the App Launchpad and dt-obs skills and foundation validation from template v1.12.0 at `ffb83b7679e40a786ad30d35a45efb729c821744`. See [delivery](../../docs/delivery.md) for the scope.
