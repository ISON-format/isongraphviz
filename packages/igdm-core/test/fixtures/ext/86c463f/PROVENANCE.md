# Vendored Ext vectors (V1b, design 39 section 11.1)

- Source: https://github.com/ISON-format/isongraph-ext (public, MIT; LICENSE copied alongside)
- Revision: commit 86c463f80e4fe223c81bd6a9eadf6a8b7cfec860 (`git describe`: `v0.4.1-39-g86c463f`); no `v0.5.0` tag exists at vendoring time (OD-6)
- Content pins (git trees at that commit): vectors/igdc1 = ba1ac814fb5500a4857b520d7bcdd97d688b7ab3; vectors/igar1 = 16238674c498302b8925f14430175b0cd69770bc; vectors/igs-addr = 68a9751da3251a988780a3ddbaba6215d0607ab2; vectors/igdm1 = ef46768c234fef34d19e9ea050dbc60e3adf49ad (identical to the v0.4.1 copy in packages/scene-core/test/fixtures/ext/v0.4.1; not copied again)
- Ext SHA256SUMS digests (each verified over the copied files): vectors/igdc1 bf92f4838443301896bd51714500a0ba90fc2e44253a367ca42707e83a29fed4; vectors/igar1 ea408cb2fd2c29056a45ce7b7a20ba849ed186ff2ff75a8ec95b5170055a4d59; vectors/igs-addr 469a9cb4c4a7c81e2d9d08ae58a0b44166eafe6c4a8be85186804e5dd0ee5e73
- Copied: 280 files (vectors/igdc1 143, vectors/igar1 134, vectors/igs-addr 3, each count including that set's SHA256SUMS), plus LICENSE (sha256 1f64d3ac0020110d5db3f228d97de760c265213a04a4d7a9cdc259c1759aab28); sha256 of every copied file in VENDOR.sha256
- Reference interpreter for parity: CPython 3.12 (unicodedata 15.0.0), ison-py 1.2.0 (OD-14)
- Use: offline fixtures only. No Ext package, import or runtime dependency. Not modified.
- Location: design 11.1 names packages/igdm-core/test/fixtures/ext/86c463f/; the oracle author may write only under fixtures/oracles-igdm/, so this copy lives here and the implementation copies it byte for byte (VENDOR.sha256 proves equality).
