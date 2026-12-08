# Live camera diagnostics

## Framing for arm work

Punches and shoulder-height arm circles need shoulders, at least one elbow and one wrist to be
inside the frame with usable model visibility. The training view now reports these groups
separately. If it says the elbows or wrists are missing, the current frame cannot produce an arm
movement count; step back or move the camera until those joints are visible. A model can return a
high-confidence point outside the picture, so the guide distinguishes confidence from whether a
joint is actually in frame.

The camera requests 640 × 360 at up to 30 fps, preserving the 16:9 preview while reducing the
amount of image data sent into the on-device pose model. The browser may negotiate a different
size or frame rate; the overlay shows negotiated video size and camera rate separately from output
pose rate.

## Compare raw and smoothed poses

In training, open **Biomechanika** and turn on **Surová jistota**. The lime biomechanical skeleton
continues to show the smoothed pose. Cyan raw bones and landmark rings show detector output before
smoothing; each edge uses the lower visibility of its endpoints, and each point uses its own
MediaPipe `visibility` as alpha. The legend marks cyan at 50% visibility and above, amber below
50%. The panel reports pose fps, camera capture fps, last and p95 model inference time, and the
active GPU or CPU delegate. Use it with **Veličiny** for per-frame joint, speed and energy metrics.
The `WORLD` left/right line
shows shoulder/elbow/wrist visibility from the 3D landmarks; `BLOK` means the same <50% arm gate
that prevents the punch analyzer from updating that hand.

The raw overlay is for diagnosis, not a second count. Punch and circle counts still use the normal
filtered training pipeline. The camera frame stays on-device; the debugging toggle does not
record or upload images.

Open the camera view at
`https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=camera&go=1` and enable
**Surová jistota** below the camera. Add `&debug=1` to the URL to open with the raw overlay enabled.
