# TabOrbit branded-browser acceptance

Run the same matrix independently in **stable Google Chrome** and **stable Microsoft Edge**. Bundled Chromium is useful CI coverage, but does not satisfy this matrix. An unpacked pass is not a browser-store install pass.

## Current test candidate

| Field | Verified value |
| --- | --- |
| Manifest | `0.9.0` (`0.9.0 Alpha`) |
| Source | [`1e8da8333a7f24bb426325e9dae23d70c7fd38a9`](https://github.com/StanTCL/taborbit/commit/1e8da8333a7f24bb426325e9dae23d70c7fd38a9), [draft PR #1](https://github.com/StanTCL/taborbit/pull/1) |
| Private ZIP | [GitHub Actions artifact 15826012647](https://github.com/StanTCL/taborbit/actions/runs/47306011782/artifacts/15826012647), expires 18 December 2026 |
| Exact-head CI | [Run #10](https://github.com/StanTCL/taborbit/actions/runs/47306011734): 4 Node suites passed; Chromium reported a tab-order assertion failure after passing worker recovery. Reproduce before deciding whether the fixture or product is at fault. |
| Chrome / Edge | Not run. Neither browser is signed off. |

This candidate is available for investigation and testing, not release. On a newer candidate, record its own source SHA, artifact link and CI result rather than reusing the evidence above.

## Prepare and install

1. Download the artifact while signed in to GitHub with repository access. Extract the outer Actions archive, then compare the SHA-256 of the inner extension ZIP with the adjacent `.sha256` file. On Windows: `Get-FileHash -Algorithm SHA256 .\TabOrbit-<version>-private-test-<sha>.zip`. Stop if it differs.
2. Extract the inner ZIP. Select the directory that contains `manifest.json` directly. Use a separate browser profile without sync or other tab extensions. Do not use a managed profile that disallows unpacked extensions.
3. In [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) open `chrome://extensions`; in [Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) open `edge://extensions`. Enable **Developer mode**, select **Load unpacked** and pick the extracted folder. Verify the version, pin the toolbar icon and note any extension errors.
4. Record browser name/version from its About page, operating system, artifact SHA, test date and extension ID. Use blank or synthetic tabs. No personal tabs are needed.
5. For movement cases, create a row of ordinary tabs, choose a **0-second** focus duration, set **centre tolerance to 0** where applicable, turn cooldown off and disable smart placement during setup. Pause while building a fixture, then resume. Use fresh fixture windows for separate cases, and allow startup protection to expire after restarting the browser.

## Test matrix

Use **Pass**, **Fail**, **Blocked** or **Not run** for each browser. For positions, use tab addresses or synthetic page labels only; “centre” means tab order in an eligible segment, not its pixel position.

| ID | Procedure and expected result | Chrome | Edge |
| --- | --- | --- | --- |
| B01 | Install in a clean profile. Popup and full Settings load, show the alpha version in Extensions, and report no extension errors. | Not run | Not run |
| B02 | Change arrangement, duration and tolerance in Settings; confirm the popup reflects them, reopen settings, then restart the browser and confirm settings persist. Use Reset defaults and verify the defaults return. | Not run | Not run |
| B03 | Stable / Adaptive / Smart Focus: activate an eligible outer tab and confirm only that tab moves into the middle region. In Strict Recency, activate known tabs in sequence and confirm the configured cluster changes without scrambling the relative order of cold tabs. With Left and Right, only the active tab moves to the chosen eligible edge. | Not run | Not run |
| B04 | Centre tolerance and focus delay: inside the tolerance region, expect no movement. Set a 2-second delay, switch tabs rapidly and confirm the superseded activation does not move. | Not run | Not run |
| B05 | New tabs: test foreground Centre, Beside opener, Follow arrangement and Chrome default; confirm a newly opened background tab stays put until selected. Test bypass separately with a nonzero focus delay. The visible Smart Focus new-tab choice in this candidate falls back to the arrangement direction; do not count specialist scoring as implemented. | Not run | Not run |
| B06 | Toolbar and shortcuts: pause, resume, create a centred tab, and undo one eligible move. Confirm pause suppresses automatic movement and undo does not reverse an entire Strict Recency rearrangement. If OS shortcuts conflict, record it and try the browser's extension shortcut editor. | Not run | Not run |
| B07 | Tab and window isolation: place a pinned tab first, a group of two tabs before a suffix of three ungrouped tabs, and open a second window. In Recent to Right, activate the first tab of the suffix and confirm only that tab moves to the last position in the same segment. Capture both windows’ exact before/after order and group membership. Enable Skip grouped tabs and select a group member; its group must remain unchanged. Start the same foreground test again; use the procedure below to trigger an activation without focusing the second window. The second window must not reorder. | Not run | Not run |
| B08 | Drag a tab manually. Re-select it within 30 seconds and confirm protection when enabled. Separately check the configured cooldown prevents repeated automatic moves. Verify a pinned tab never moves. | Not run | Not run |
| B09 | Service worker: exercise Smart Focus, let the worker become idle without a DevTools inspector holding it alive, and reactivate a tab. Observe restart and check behaviour if your runner can establish those facts; otherwise mark this row Blocked. A full browser restart is not equivalent to a worker restart and is not expected to keep session-only scores. | Not run | Not run |
| B10 | In-place unpacked upgrade rehearsal: install an identified earlier alpha in a disposable profile, set nondefault values, replace its files in the **same folder** with the tested candidate, click **Reload** and verify the extension ID and settings. Record old/new versions and SHAs. This also applies to same-version developer iterations; it does not establish store updates or downgrade support. | Not run | Not run |
| B11 | Start or restore a disposable browser session and check for unwanted reorder during startup. Record what happened; reliable detection of every restored tab is not a supported guarantee. | Not run | Not run |

### B07: activate without focusing the test window

A mouse click in the second window brings it to the foreground and is not a valid background-activation test. In the disposable profile, open TabOrbit Options in the primary window, then open its DevTools console **docked into that primary window**. Note the primary window ID with `(await chrome.tabs.getCurrent()).windowId`, and inspect IDs and order with `(await chrome.windows.getAll({populate:true})).map(w => ({id:w.id, focused:w.focused, order:w.tabs.map(t => t.id)}))`. Confirm the other test window is unfocused. From that console, use `await chrome.tabs.update(tabId, {active:true})`, replacing `tabId` with an inactive blank tab ID from the other test window. Verify the first window stays focused and the second window’s tab sequence does not change, other than which tab is active. Close DevTools after this case so it cannot interfere with the idle worker case.

## Report a failure

Record the matrix ID, candidate SHA, browser version, OS, relevant settings, extension ID, exact reproduction steps, and expected versus actual tab order. For B07, capture before/after IDs or synthetic labels, pinned state, group boundaries and focused window. Attach a screenshot or extension error only if it contains no personal profile data. Link the report to the candidate PR; do not overwrite earlier evidence. Treat any reproducible pinned-tab, group-crossing, window-isolation, uninstall/reload, or settings-loss problem as a candidate blocker.
