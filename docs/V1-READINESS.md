# TabOrbit 1.0 readiness

The [v0.9.14 baseline readiness checks](https://github.com/StanTCL/taborbit/actions/runs/47337153590) passed. This is a private 1.0.0 release candidate, not a public stable release.

- [ ] Keep the full Node regression suite green, including older settings-backup compatibility and common defaults across Settings, popup and worker.
- [ ] Verify the manifest remains storage-only, without host access.
- [ ] Verify the unpacked ZIP, documentation, per-file inventory, and SHA-256 on the exact candidate.
- [ ] Prepare the 1.0.0 candidate from the reviewed baseline and rerun the same checks against its exact commit.
- [ ] Keep old backups compatible and preserve the existing unpacked extension folder during upgrades, so reloading does not create a second extension identity.

**Coverage:** No new Chrome, Edge, or Chromium testing is planned for this upgrade. The settings checks validate data and defaults, not a live browser install or upgrade. The earlier Chromium check for v0.9.1 is historical only. Store submission, release tags and merging are separate from this review.
