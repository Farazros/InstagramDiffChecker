# IgDiffChecker for Microsoft Edge

A local-only Edge extension that compares the followers and following lists visible to you on Instagram. It stores snapshots in Edge extension storage; no account data is sent to a server.

## Run locally

1. Install dependencies with `npm install`.
2. Build with `npm run build`.
3. Open `edge://extensions`, enable **Developer mode**, and choose **Load unpacked**.
4. Select `.output/chrome-mv3` from this project.
5. Pin the extension, open Instagram, sign in, and visit the profile you want to compare.
6. Click the extension icon to open its side panel. Collect followers and then collect following.

Collection runs directly in the active Instagram tab beside the extension side panel. Keep that tab open and visible until the list is complete, because Instagram loads accounts through its rendered dialog.

For development, run `npm run dev` and load `.output/chrome-mv3-dev` in Edge.

## How comparison works

- **Not back:** accounts you follow that are not in the collected followers list.
- **Fans:** followers you do not follow.
- **Unfollowers:** accounts in the previously saved followers collection that are absent from the newest one.

Re-collecting followers moves the previous followers list into history. Data can be exported as JSON or cleared from the panel.

The panel follows the language reported by Instagram. Swedish (`sv`) is translated fully and other languages currently fall back to English.

Each collection is checked against the exact total displayed on the profile. A list is marked **Complete** only when at least that many unique usernames were collected. Comparisons remain visible for partial lists, but the panel warns that they may be inaccurate. Unfollowers are only calculated between two verified complete follower collections.

## Limitations and privacy

Instagram does not provide a stable public browser API for this feature, so collection reads the rendered followers/following dialog and may need updates if Instagram changes its layout. The collector accumulates unique usernames even when Instagram virtualizes and removes old rows from the page. Keep the Instagram tab open while collecting. Very large lists can take several minutes and Instagram may temporarily limit repeated requests. The extension never asks for or stores your password.

## Commands

- `npm run compile` — TypeScript check
- `npm run build` — production Edge/Chromium build
- `npm run zip` — distributable ZIP
