# MusiCube

MusiCube is a browser instrument that reads the eight outer stickers of a cube face as eight beats. Turn a layer to change the rhythm, then play the same pattern with different pitches.

[Run locally](#run-locally) · [Follow a turn through the code](#from-a-turn-to-a-note) · [Setup and troubleshooting](docs/RUNNING.md)

![MusiCube during playback. The front face of the cube matches the eight colored beats above the piano roll.](docs/workbench.png)

## Listen for three changes

1. On a fresh load, click **Play motif**. The front face is green, so you hear one melody note per beat. Switch off **Harmony playback** to hear the melody alone.
2. Press **R** once. The right column turns white. Listen for five evenly spaced notes on beats **3, 5 and 8**. Each group takes exactly as long as the single note it replaced.
3. Click **Reroll pitches**. The melody can change while those three groups stay in place.

Why those beats? The instrument reads each row from left to right and skips the center.

| Front face | Left | Middle | Right after R |
| --- | --- | --- | --- |
| Top | 1 | 2 | **3** |
| Middle | 4 | — | **5** |
| Bottom | 6 | 7 | **8** |

This example uses the default **Expanded rhythms** setting. Drag a sticker to turn another layer. Drag the empty space around the cube to change your view. You can save the result as MIDI, MusicXML or WAV.

## Run locally

Use Node.js 24 with npm and a desktop browser with WebGL 2 and Web Audio.

```sh
git clone https://github.com/WhatTheLuck/MusiCube-Maker-Portfolio.git
cd MusiCube-Maker-Portfolio
npm ci
npm run dev
```

Open the local URL printed by Vite, usually [http://localhost:5173](http://localhost:5173). The built-in synth works while optional instrument samples load. The app runs in the browser and needs no account or API key.

For a ZIP download, testing instructions and help with audio, see the [running guide](docs/RUNNING.md).

## From a turn to a note

An earlier version assigned one family of rhythms to a whole face. In that mode, moving a white sticker onto the front face made no difference to its rhythm. The current version reads the color of each sticker. That change makes it possible to hear which part of the face a turn affected.

| Step | What the code does |
| --- | --- |
| [Turn the cube](src/cube.ts) | `applyMove` updates each affected piece's position and orientation. `readMotifFace` puts the visible stickers in beat order. |
| [Choose a rhythm](src/music.ts) | `rhythmForSticker` selects a one-beat pattern. For colors with several patterns, the piece ID and revision keep the choice stable when pitches are rerolled. |
| [Choose pitches](src/music.ts) | `choosePitch` draws from the current chord. If no note fits the preferred interval, it picks a closest available chord tone. |
| [Play and display](src/audio.ts) | The audio engine schedules the notes. The [score](src/components/StaffNotation.tsx) and [piano roll](src/App.tsx) show the same motif. |

**Face harmony** uses all nine stickers. It [combines their pitches](src/faceHarmony.ts) into a single pattern and removes duplicate notes. Try it before and after the same right turn.

**3D state space** shows how legal turns connect cube arrangements. The [graph](src/stateSpace.ts) groups equivalent patterns under rotations, reflections and color relabeling. The instrument keeps the actual colors for playback. A gold line traces a route through the states discovered so far. A shorter route may still exist.

## About this repository

This repository is a source snapshot prepared for the MIT Maker Portfolio. Its commit history starts with the portfolio edition. Earlier development took place in a separate repository.

React and TypeScript handle the interface. Three.js, React Three Fiber and Drei render the cube. Tone.js provides the built-in synthesizer. The optional Splendid Grand and MusyngKite sounds load through smplr. The [package manifest](package.json) lists the dependencies, including fonts and icons.
