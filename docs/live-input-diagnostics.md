# Live camera diagnostics

## Framing for arm work

Punches and shoulder-height arm circles need shoulders, at least one elbow and one wrist to be
inside the frame with usable model visibility. The training view now reports these groups
separately. If it says the elbows or wrists are missing, the current frame cannot produce an arm
movement count; step back or move the camera until those joints are visible. A model can return a
high-confidence point outside the picture, so the guide distinguishes confidence from whether a
joint is actually in frame.

The camera requests 640 × 480 at up to 30 fps. This reduces the amount of image data sent into the
on-device pose model while keeping enough detail for arm landmarks. The browser may negotiate a
different size or frame rate; the diagnostics show the rate the camera path is actually delivering.

## Compare raw and smoothed poses

In training, open **Biomechanika** and turn on **Surová jistota**. The lime biomechanical skeleton
continues to show the pose after smoothing. Cyan raw landmark rings show detector output before
smoothing; their opacity follows MediaPipe's per-landmark `visibility` value, and amber marks a
point below the 0.5 framing threshold. The small panel reports pose fps, the last model inference
time in milliseconds and the active GPU or CPU delegate. Use it with **Veličiny** for per-frame
joint, speed and energy metrics.

The raw overlay is for diagnosis, not a second count. Punch and circle counts still use the normal
filtered training pipeline. The camera frame stays on-device; the debugging toggle does not
record or upload images.

Open the camera view at
`https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=camera&go=1` and enable
**Surová jistota** below the camera. Add `&debug=1` to the URL to open with the raw overlay enabled.
