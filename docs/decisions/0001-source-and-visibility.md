# 0001: Rebuild from scratch, public repository, camera-first

Date: 2026-12-06 (Claude Code session e06176ff-b148-4e84-b339-7b91910a3e83)

## Owner answers (verbatim)

- Q: "The Prismatic BoxER source isn't on this Mac or on GitHub. It only exists in ChatGPT Sites,
  along with the Flipper source and PRISMATIC-BOXER-PROMPT.md. Where should the code for the new
  repository come from?" A: "I'll export it (Recommended)".
- Q: "Should the GitHub repository korczis/prismatic-boxer be public or private? GitHub Pages
  serves the site publicly either way, including your portrait in the header. Training data
  stays only in the browser (localStorage)." A: "Public repo".
- Follow-up, same session, before any export arrived: "ja to potrebuji napojit na rozpoznani
  obrazu / at to muzu jen zapnout kameru a vse se diagnostikuje / udeleje z toho celej projekt /
  Pouzij best tech", then "/orchestrate" with the SIG-NIHL brief pasted.

## Decision

The project is rebuilt in this repository instead of importing the ChatGPT Sites export: the
owner's new requirement (turn on the camera and everything is diagnosed) changes the core, and
the export never arrived. The SIG-NIHL brief's requirements (one guided routine, one journal
record, restore on reload, the 900 s / 285 s / 20 reps accounting) are carried over to this
codebase; its file references (dist/runner.mjs, flipper/) describe the ChatGPT version and do
not exist here.

- Recognition runs in the browser (MediaPipe Pose Landmarker, WebAssembly, GPU delegate with a
  CPU fallback). No frame leaves the device.
- The portrait is cropped from the owner's screenshot of the ChatGPT version, at 352x292 px,
  until the original file is supplied.
- The Flipper Zero companion is out of scope until its source is available.
