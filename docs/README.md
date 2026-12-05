# TabOrbit v1.13.0 RC

## Install or upgrade

- **New unpacked install:** Verify the ZIP's SHA-256, extract the ZIP, and open your browser's Extensions page. Enable Developer mode, choose **Load unpacked**, and select the folder containing `manifest.json`.
- **Existing unpacked install:** Keep a copy of your previous ZIP. Replace the files in the existing extension folder and reload its existing entry on the Extensions page. Do not uninstall first or move the folder if you want to retain the existing extension identity and preferences.
- **Rollback:** Restore the previous files to that same folder and reload the same entry. Existing preferences are not migrated or reset. The settings format is unchanged.
- This ZIP is not a store installer. See [release notes](RELEASE-NOTES.md) for what was and was not checked.

## Quick start

Left-click the toolbar icon for Stage, a new centred tab, pause, move or Undo. Right-click opens Chrome’s own extension menu. Use **Settings → Arrangement** for focus delay, centre tolerance and other defaults. Stable Centre is the default. Adaptive Centre favours familiar neighbours; Strict Recency can move several tabs; Smart Focus weights recency, frequency and opener relationships. **Move to Front** and **Move to Back** use the first and last eligible positions. In Settings, **New tab position** also offers Front and Back independently. Neither option crosses pinned tabs or group boundaries.

To move the current tab without changing your arrangement, use **Front**, **Centre**, or **Back** under **Move this tab once**. The action works while automation is paused and respects pinned tabs and group boundaries.

In Settings → **After closing a tab**, choose **Browser default** (default), **Last used tab in this window**, or **Opener when known**. This changes focus after you close the active tab; it never closes tabs itself. Background or window closes, ambiguous events, and later tab selections leave the browser in charge.

Keyboard shortcuts: **Alt+Shift+R** pause/resume, **Alt+Shift+T** create a centred tab, **Alt+Shift+U** undo the last eligible action. Pinned tabs are not moved. TabOrbit respects tab-group boundaries and only arranges the focused window. The browser controls tab strip scrolling and visible centring.

The RC ZIP includes a full offline feature guide in `docs/FEATURES.md` and a verified file inventory in `docs/BUILD-CONTENTS.json`. This package was checked without launching a browser.

## Back up or restore settings

Open full Settings, then **Settings backup**. Use **Export settings** to save a local JSON file. To restore, choose that file, wait for validation and select **Restore settings**. Only valid preferences in the file are applied; other preferences stay as they were. Tabs and browsing history are not included.

## A different position for tabs opened from another tab

In full Settings, set **New tab position** for ordinary foreground tabs. Under **Tabs with an opener**, keep the default or pick a different position for tabs the browser links to an opener. TabOrbit does not inspect page URLs and cannot identify every creation source.

## Set a rule for one window or pause for 15 minutes

Use **This window → Arrangement for this window** in the popup to override the default or leave that window untouched by automation. Manual moves and Undo still work. The override lasts until you close that window or restart the browser.

**Pause for 15 minutes** pauses automatic behaviour across windows. The popup shows the expiry and offers **End timed pause**. Automation resumes on the next eligible event after expiry unless manual pause remains on. The timer survives a worker restart but ends when the browser restarts.

## Undo a move or see why nothing moved

Use **Last tab** to toggle between the two tabs you last used in this window without moving them. Assign **Back to last tab** in Chrome’s extension shortcuts if you want a key. It does not reset Stage.

Use Undo in the popup or **Alt+Shift+U**. It can reverse a whole Strict Recency rearrangement and remembers up to eight recent actions in the current window, for up to 10 minutes while the worker is alive. A changed tab order or group boundary can make an old action unsafe to undo.

Open **This window → Why did this tab move?** in the popup to see why the current tab did or didn’t move. **Check again** refreshes it, and **No recent decision** means TabOrbit has no reliable reason for this tab.

## Put one idle tab to sleep

In the Stage side panel, open **Idle-tab sleep** above the tab list and select **Sleep after 1 hour** on an eligible background tab. You can **Cancel sleep** until it runs. Using or navigating the tab cancels the request; closing the browser clears session timers. A **Sleeping** tab stays in the strip and reloads on selection. Only schedule tabs you can safely reload: unsaved changes may be lost. TabOrbit skips Stage queues, active Stage windows and saved-demo review windows; Chrome’s own Memory Saver is separate.

## Run a demo with Stage

1. In one window, open your demo tabs. In TabOrbit, choose **Open Stage side panel**, use **Add this tab** as you browse or tick multiple tabs, then drag them into order or use ↑ / ↓. Long names stay on one line; hover a title to read it in full. Stage highlights the current tab on open; select **Find current tab** to reveal it again without switching tabs. Select **Show tab titles** only if you want names instead of tab-strip numbers; this uses Chrome’s optional Tabs permission. TabOrbit never saves titles or reads URLs.
2. Check **Starts at step 1**, then select **Start Stage** at the top, next to **Add this tab**. Replace or remove unavailable steps in the same panel before starting. During a presentation, **Skip to step** names the destination when a queued tab is missing. Use **Previous**, **Next**, or the suggested **Alt+Shift+D** shortcut for Next. Change the shortcut or assign one to **Back to Demo** in the browser’s extension shortcuts page.
3. If you leave the current demo tab to answer a question, click **Back to Demo** to return to the same step. If that tab was closed or moved, use **Next** or **Previous** for a still-open step.
4. Select **End Stage** to restore automatic placement in this window. The queue does not survive closing this window or restarting the browser. Stage is not a screen-sharing privacy control.

To open a separate tab, click **+ New centred tab** at the top of the popup. It won’t join the presentation queue.

### Private pilot: Open demo

In the Stage side panel, build a queue, then expand **Saved demos → Save as demo**. If needed, allow optional Tabs access to review the URLs; check only what you want to save. Only selected HTTP(S) URLs and the demo name are stored on this device in this browser profile. No cloud sync, export, notes, or payment. Do not save links with credentials, tokens, or private class data.

Select a saved demo and **Open demo**. It opens a separate browser window without starting Stage. Select **Review in new demo window**, then check the opened pages and any redirects or URLs that could not be verified. You can explicitly use the opened tabs for this session or adjust the queue. Press **Start Stage** separately. **Remove saved demo** removes the stored copy but does not close tabs. Normal Stage queues still use IDs only.
