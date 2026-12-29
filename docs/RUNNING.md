# Running MusiCube

[Back to the project](../README.md)

## Start from a ZIP

1. Install Node.js 24 with npm. Open a new terminal and check that `node -v` and `npm -v` both print version numbers.
2. [Download the source ZIP](https://github.com/WhatTheLuck/MusiCube-Maker-Portfolio/archive/refs/heads/main.zip) and extract it.
3. Open the folder containing `package.json` in Terminal on macOS or Linux, or in PowerShell on Windows. In Windows File Explorer, you can right-click the folder and choose **Open in Terminal**.
4. Run the following commands. The first downloads the dependencies in `package-lock.json`. The second starts the local web server.

```sh
npm ci
npm run dev
```

Open the **Local** address shown by Vite. Keep that terminal open while playing. Press **Ctrl+C** in the terminal to stop the server. On later visits, run `npm run dev` in the same directory.

If you cloned the repository with Git, start at step 3. This edition was tested on Windows with Node.js 24.14.0, npm 11.9.0 and Microsoft Edge.

## Check the instrument

- Click **Play motif**. Watch the highlight move across the eight beats. Let playback finish or press **Stop**.
- Keep **Front** and **Expanded rhythms** selected. Press **R** once and look for **Quintuplet** on beats 3, 5 and 8.
- Turn a few more layers, then open **3D state space**. The cyan ring marks the current state. Select **Walk** and click a nearby node to follow a path turn by turn.
- Return to **Music workbench**. Choose **MIDI** for note events, **MusicXML** for notation or **WAV** for rendered audio. Save a result you like before reloading the page. Pitches can vary between sessions.

## Test and build

Run these commands from the project root after `npm ci`.

```sh
npm test
npm run build
npm run preview
```

Vitest runs the test suite once. The build checks TypeScript and writes the production files to `dist/`. Open the preview URL printed in the terminal, usually [http://localhost:4173](http://localhost:4173). Use the server URL so the browser can load the JavaScript modules and the state-space worker.

The [cube tests](../src/cube.test.ts) check moves and inverses. The [rhythm tests](../src/music.test.ts) check that each subdivision fills exactly one beat. The [graph tests](../src/stateSpaceMetric.test.ts) check that a path back to the solved state stays visible even when the view is limited to nearby nodes.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| PowerShell blocks `npm.ps1` | Run `npm.cmd ci` and `npm.cmd run dev` in the same folder. |
| npm cannot find the project | Check that the current directory contains both `package.json` and `package-lock.json`. A ZIP may unpack to a nested folder. |
| The page is blank | Use the URL from the terminal. Open it in a current desktop browser with WebGL 2 and hardware acceleration enabled. |
| The cube moves silently | Click **Play motif** to allow browser audio. Check the tab's sound settings and choose **Instant synth · Tone.js**. |
| A sampled instrument is unavailable | Optional samples download in the background and need an internet connection. The synth works independently of those downloads. |
| A letter key does nothing | Click outside the input fields, wait for the current turn to finish, or use the on-screen **Keyboard turns** buttons. |
