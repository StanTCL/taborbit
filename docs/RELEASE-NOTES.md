# 2.1.0
- Added smart foreground new-tab placement and optional immediate bypass.
- Added Alt+Shift+T direct creation at a safe centre index.
- Added Adaptive Centre, a single-move heuristic that chooses the better of two middle positions; it does not fully sort the recent cluster.
- Preserved settings, sliders, pinned/group protections and existing modes.
- Regression tests: 31,300 existing ordering cases, 30,300 adaptive cases, two adjacent target cases and mocked settings/background tests.
- Native viewport centring and precise session-restore classification remain limitations.

## 2.2.0
- Toolbar popup with pause, arrangement, duration/tolerance sliders, smart new tabs, centred creation and undo.
- Manual moves protected for 30 seconds; configurable per-tab cooldown (default 3 seconds).
- Direct creation and undo share the movement queue; startup event suppresses automation for 10 seconds.
- Undo restores the last individual eligible move, not an entire strict-mode rearrangement. Temporary safeguards and undo are worker-memory only and reset on worker suspension. Chrome native viewport remains outside extension control.
- Existing ordering/settings/background mock suites passed; native browser test did not complete.
