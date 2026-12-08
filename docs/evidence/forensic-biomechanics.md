# BoxER measurement science: a literature dossier

Status: research dossier, 2026-12-08. BoxER's error budgets
([`content/budgets/`](../../content/budgets/)) take their values from section 8a, and the
method behind them is summarised in [recognition.md](../recognition.md#metodika-a-důkazy-method-and-evidence).
Sources: [`content/sources.json`](../../content/sources.json) (59 entries, each checked against
Crossref, Europe PMC, the publisher or the official document, each with its kind).
Simulations: [`scripts/evidence/sim.py`](../../scripts/evidence/sim.py) and
[`scripts/evidence/sim_angle.py`](../../scripts/evidence/sim_angle.py) (pure Python, seeded),
outputs in [`sim-output.txt`](../../scripts/evidence/sim-output.txt) and
[`sim-angle-output.txt`](../../scripts/evidence/sim-angle-output.txt).
[`tests/unit/evidence.test.ts`](../../tests/unit/evidence.test.ts) reruns both and checks every
`[I-sim]` number below against their output.

**Marking.** `[S: id]` = stated in the source with that id. `[I]` = the dossier's own inference or arithmetic.
`[I-sim]` = result of the simulations above (a model, not a measurement of people). A number with
no mark does not appear in this document.

---

## 1. Sampling rates

### Findings

- Gait is a low-bandwidth signal: Winter's heel-marker analysis puts more than 99% of signal power
  below the 7th harmonic of stride frequency, i.e. below about 6–7 Hz at normal walking
  [S: winter2009, quoted second-hand from the book; not read first-hand]. Common practice for
  running is a 10 Hz cutoff: residual analysis gave 10 Hz, and the FFT method gave 10 Hz for 95%
  and 25 Hz for 99% of power at 4 m/s [S: sinclair2013].
- Punches are much faster. The fist travelled 0.49 m within 0.1 s of the start of a heavyweight's
  punch, reaching 8.9 m/s at impact [S: atha1985]. Peak fist velocity (6.6–12.5 m/s) is reached
  8–21 ms *before* contact [S: whiting1988]. Peak force came within 14 ms of contact [S: atha1985].
  Contact lasted about 20 ms (jab) and 30 ms (cross) [S: mosler2024]. Punch-force labs sample at
  2000 Hz [S: finlay2023; mosler2024], punch-kinematics labs at 200–240 Hz with a 10 Hz low-pass
  [S: xu2024; dinu2020].
- Signals sampled above the Nyquist rate can be reconstructed between samples (sinc
  interpolation), so a sub-frame peak can be estimated if the band limit really holds
  [S: hamill1997]. A 100 ms speed pulse carries energy well above 10 Hz, so at 30 fps (Nyquist
  15 Hz) it does not hold [I].
- Peak attenuation versus fps. No peer-reviewed study was found of peak fist-speed error as a
  function of frame rate. Frame rate does change measured peaks in fast tasks: 30 vs 120 fps
  changed frontal-plane knee projection angles by 2.2–3.5° in landing and cutting
  [S: alenzi2025]. Low frame rate limits short gait phases at 25 Hz [S: stenum2021]. The simulation
  of a Hann-shaped speed pulse sampled at random phase, peak taken from central differences,
  gives the following ratio of measured to true peak (mean / 5th percentile) [I-sim]:

| Pulse width (full) | 15 fps | 30 fps | 60 fps | 120 fps | 240 fps |
|---|---|---|---|---|---|
| 80 ms (fast jab extension) | 0.30 / 0.30 | 0.57 / 0.53 | 0.84 / 0.80 | 0.96 / 0.94 | 0.99 / 0.99 |
| 100 ms | 0.37 / 0.37 | 0.67 / 0.61 | 0.90 / 0.86 | 0.97 / 0.96 | 0.99 / 0.99 |
| 150 ms | 0.54 / 0.50 | 0.83 / 0.78 | 0.95 / 0.94 | 0.99 / 0.98 | 1.00 |
| 300 ms (BoxER's synthetic punch) | 0.83 / 0.78 | 0.95 / 0.94 | 0.99 | 1.00 | 1.00 |
| 1000 ms (squat phase) | 0.98 | 0.995 | 1.00 | 1.00 | 1.00 |

  Peak *acceleration* from a second difference fares worse: 0.47 (80 ms) to 0.60 (100 ms) at
  30 fps. The RMS timing error of the peak is about 0.29 frame intervals whatever the pulse:
  9.8 ms at 30 fps, 4.9 ms at 60, 2.4 ms at 120 [I-sim], consistent with the GUM rectangular
  model u = T/√12 = 9.6 ms at 30 fps [S: gum2008 4.3.7 applied; I].
- Mechanical work from markerless capture: 50 Hz was enough for external work (RMSD 1.4%) and
  100 Hz for internal work (RMSD 0.9%), against a 200 Hz eight-camera reference. Lower resolution
  was far more damaging, with about 640% RMSD at quarter resolution [S: emmerson2026]. For running
  joint angles, a meta-analysis found no consistent advantage of higher frame rates
  [S: gao2026].
- Forensic video: identification studies used ≥ 20 fps, CCTV is often below 8 fps, and the
  ability to identify gait features falls as frame rate falls [S: rs-primer2017; birch2014].

### What BoxER must do

1. Measure the real frame interval of every frame (the WICG `requestVideoFrameCallback` metadata
   gives `captureTime` and `presentedFrames` [S: wicg-rvfc]) and store it. SWGDE: a velocity
   "relies upon a known, regular frame rate" [S: swgde-photogrammetry]. Show the measured fps and
   the dropped-frame count next to every rate quantity [I].
2. Gate each quantity on the measured fps (table 8a). Below the gate, show "not available at this
   frame rate", not a number [I].
3. Never compute derivatives with the nominal fps. Use the actual timestamps (BoxER's kernel
   already uses `dt` from timestamps) [I].

---

## 2. Filtering and differentiation

### Findings

- Differentiation amplifies noise in proportion to frame rate. With white position noise σ, a
  central-difference speed has SD σ·fs/√2 and a second-difference acceleration has SD √6·σ·fs²
  [I, closed form]. With σ = 5 mm: speed SD 0.11 m/s at 30 fps and 0.85 m/s at 240 fps;
  acceleration SD 11 m/s² at 30 fps and 705 m/s² at 240 fps [I]. A higher fps therefore *needs*
  filtering. Even in a 250 Hz marker lab, filtered acceleration agreed poorly with unfiltered
  (ICC 0.21–0.87 at 25 Hz) [S: sinclair2013].
- Butterworth practice. Forward-and-reverse passes make the filter zero-lag [S: robertson2003].
  The usual "4th-order zero-lag" filter is a 2nd-order design run both ways [I]; stenum2021 used
  one at 5 Hz on pose keypoints [S: stenum2021]. Butterworth
  is underdamped, so it overshoots rapid transitions, but it is still preferred for data that will
  be differentiated twice [S: robertson2003]. Running the filter twice lowers the effective
  cutoff, so the design cutoff must be corrected to keep −3 dB at the intended frequency
  [I: standard derivation; the multiple-pass issue is discussed in robertson2003].
- Cutoff selection. Winter's residual analysis picks the knee of the residual-vs-cutoff curve
  [S: winter2009; sinclair2013]. It gives cutoffs significantly lower than the optimum for second
  derivatives, especially at high sampling rates. Yu et al. estimate the optimum from the
  sampling rate and the noise level (R² = 0.96 against the true optimum) [S: yu1999]. Challis
  chooses the cutoff at which the residual is closest to white noise [S: challis1999]. On 1440
  known-truth signals no single automatic method won in every case [S: giakas1997].
- Filter choice changes derived kinetics materially: peak knee abduction moment was 1.27 vs
  1.64 Nm/kg and hip flexion 3.64 vs 5.92 Nm/kg under two cutoff combinations
  [S: kristianslund2012].
- One Euro filter: a first-order low-pass whose cutoff is min_cutoff + β·|ẋ̂|, with the speed
  itself low-passed at d_cutoff [S: casiez2012]. At rest its lag is τ = 1/(2π·f_c): 106 ms at
  BoxER's min_cutoff 1.5 Hz, and 159 ms for its speed estimate at d_cutoff 1 Hz [I]. It is a
  causal real-time smoother, not a measurement filter.
- BoxER specifics (code read, `src/kernel/index.ts`). Defaults are min_cutoff 1.5 Hz, β 10,
  d_cutoff 1 Hz, applied with the same parameters to normalised image coordinates and to world
  metres. The comment says the defaults were "tuned on the synthetic athlete … a 300 ms straight
  punch". Three problems follow [I]:
  (a) the citation read "Casiraghi et al. 2012"; the authors are Casiez, Roussel and Vogel
  [S: casiez2012] (corrected in `src/kernel/index.ts` and `docs/wasm.md`; the kernel crate's
  header still carries the old name);
  (b) β has units (Hz per unit/s), so one β means different filters on image units and on metres;
  (c) real straight punches reach the target within about 100 ms [S: atha1985], so tuning on a
  300 ms punch hides the problem.
  Simulated through these defaults, a 100 ms pulse at 30 fps reads 0.58 (image units) or 0.63
  (metres) of its true peak speed. At 120–240 fps the *adaptive* cutoff makes the output catch up
  faster than the signal, so for punch-like pulses of 100–200 ms (both channels) and of 80 ms in
  metres peak speed is **over**-read by 3–15% and peak acceleration by 22–68% [I-sim]. The 80 ms
  pulse in image units still **under**-reads at 120 fps (0.957 of its peak), and a 300 ms pulse in
  metres is over-read by only 1.7–2.1% [I-sim]. Either way the One Euro output must not feed
  peak-speed or acceleration readouts.
  *Corrected 2026-12-08 by the rerun in `tests/unit/evidence.test.ts`: the first text said
  "over-read by 3–15%" for every pulse at 120–240 fps, which the simulation's own output does not
  give for the 80 ms image-unit and the 300 ms metre pulses.*

### What BoxER must do

1. Split the pipeline. The One Euro output serves display and the skeleton. Measured quantities
   come from the raw landmarks through a zero-lag dual-pass Butterworth over a sliding window,
   reported with a latency of half a window, or from an offline replay [I].
2. Choose the cutoff per quantity by a documented rule: residual analysis, Yu et al. or Challis,
   with the rule and the chosen value stored with the result. Use the same cutoff for every
   signal that enters one equation [S: kristianslund2012; I].
3. Fix the One Euro citation, and give image and world channels their own β [S: casiez2012; I].
4. Report peak speeds from central differences of unfiltered or zero-lag-filtered positions.
   Without adaptive smoothing they are biased low, so they can be labelled "at least" (minus the
   noise allowance) [I-sim].

---

## 3. Accuracy of markerless and monocular pose estimation

### Findings (numbers against marker-based references unless noted)

- **Sagittal lower limb, side view, best case.** OpenPose at 25 fps: MAE hip 4.0°, knee 5.6°,
  ankle 7.4° [S: stenum2021]. OpenPose hip 3.7 ± 1.3°, knee 5.1 ± 2.5°; MoveNet Thunder hip
  4.6 ± 1.8° [S: washabaugh2022]. Running meta-analysis pooled RMSE: hip 3.84°, knee 4.30°, ankle
  3.93° [S: gao2026].
- **MediaPipe specifically.**
  - Squat, phones at 30 fps: knee-angle median RMSE 10.7° on the camera-side knee and 25.1° on
    the far-side knee. Monocular 3D position median RMSE was 56.3 mm vs 30.1 mm for stereo
    fusion. Frontal monocular was worse than lateral [S: dill2024].
  - Accuracy depends strongly on viewing angle and exercise, and the z output is noisy
    [S: dill2023].
  - Front-facing 30 fps vs Qualisys: overall absolute error 8.57 ± 3.06°; elbow flexion median
    13.6–15.9° (RMS ≈ 22°) [S: lafayette2022].
  - Upper limb across three viewpoints: planar shoulder abduction RMSE 9.0–11.2° (ICC 0.63–0.82);
    out-of-plane motion and pronation RMSE > 30° (ICC ≤ 0.34) [S: shrestha2026].
  - BlazePose Heavy, knee, against 2D annotation (not mocap): squat ICC 0.773 with a confidence
    gate ≥ 0.3, falling to 0.428 with RMSE 25.4° without it. Static RMSE 15.5° against goniometer
    targets, with angle-dependent signed error. 15.7% of observations failed the gate
    [S: yue2026].
- **Systematic bias.** Pose-model joint centres sit 30–50 mm off marker-based hip and knee centres,
    because training labels define joints differently [S: needham2021]. Open-source pose models
    were not designed for biomechanics, and joint angles are "not yet sufficiently accurate for
    clinical applications" [S: wade2022].
- **Planes and occlusion.** Results are most consistent for sagittal hip and knee flexion. Frontal,
  transverse and occluded-side estimates are less robust [S: gholami2026; dill2024].
- **Camera angle, geometry only.** A planar joint filmed with the camera yawed off perpendicular
  has a projection error even with perfect landmarks: ≤ 0.7° at 10°, ≤ 2.9° at 20°, ≤ 6.6° at 30°
  and ≤ 15.4° at 45° for knee angles of 70–170° with 0–20° shank lean [I-sim, orthographic].
- **World landmarks** are hip-centred, in metres [S: mediapipe-docs], predicted by a network from
  one RGB image [S: grishchenko2022]. Absolute scale from one view comes from a learned body-size
  prior, so speeds in m/s carry a scale error that grows as the user's size departs from that
  prior [I]. Forces from video need at least two smartphones plus a musculoskeletal model, as in
  OpenCap [S: uhlrich2023].
- **Validation practice is weak.** Of 128 smartphone studies, no validity-metric family was
  reported by a majority, and 21 reported none [S: gong2026].

### What BoxER must do

1. Declare a per-joint, per-view error. Sagittal knee/hip from a side view: ±5–11° (1 SD-like),
   far-side joints not reported. Elbow and shoulder: ±10–22°. Out-of-plane: not reported
   [S: as above; I for the synthesis].
2. Report a joint only when its landmarks pass a visibility gate and it is on the camera side
   [S: yue2026; dill2024].
3. Never derive anything from MediaPipe z alone, or from world-landmark depth, as a measured
   value [S: dill2023; dill2024].

---

## 4. Punch and striking biomechanics

### Findings

| Quantity | Value | Source |
|---|---|---|
| Straight punch at Hybrid III face | 9.14 ± 2.06 m/s; force 3427 ± 811 N; effective mass 2.9 ± 2.0 kg | walilko2005 |
| Pro heavyweight | 8.9 m/s at impact, 4096 N, peak within 14 ms of contact | atha1985 |
| Bag punches | contact 5.9–8.2 m/s; peaks 6.6–12.5 m/s, 8–21 ms before contact | whiting1988 |
| Single maximal vs combinations | 9.26 ± 2.09 vs 7.49–8.01 m/s; hooks faster than jab/cross | piorkowski2011 |
| Six punches, amateurs | lead hook 11.95 ± 1.84 m/s; jab delivery ~405 ms; shoulder ω up to 1070°/s; elbow 651°/s | stanley2018 |
| Elite (IMU 240 Hz) | cross 8.1, hook 11.2, uppercut 10.2 m/s | dinu2020 |
| Air punches (200 Hz video) | cross 7.3–8.5, uppercut 9.9–11.0 m/s; elbow 10.4–11.6 rad/s | xu2024 |
| Force plate, elite amateurs | jab 1645 ± 537 N, cross 2425 ± 545 N, hooks 2524–2624 N | finlay2023 |
| Dynamometer | rear hand ≈ 2381 (novice) to ≈ 4800 N (elite) | smith2000 |
| Contact time | jab ≈ 20 ms, cross ≈ 30 ms | mosler2024 |

- Effective mass is the athlete's inertial contribution to momentum transfer during impact.
  Punching adds force *during* contact, which strains the simple model [S: lenetsky2015].
  Impulse is J = ∫F dt over a 10–30 ms contact. Force is m_eff·Δv/Δt with an m_eff whose
  between-boxer SD equals 69% of its mean [S: walilko2005 numbers; I arithmetic]. Even a perfect
  speed therefore gives force only to about ±70% (1 SD) from the mass term alone, before the
  unknown Δt is counted [I].
- Shadowboxing has no contact, so contact force, impulse and effective mass are undefined for
  BoxER's main use case [I]. IMU-estimated "forces" are themselves model outputs, with SDs of
  1470–1820 N in elites [S: dinu2020].
- Punch phases (initiation, execution, impact; hooks add a wind-up) give the event definitions a
  duration measurement needs [S: lenetsky2020].

### What BoxER must do

1. Present fist/wrist speed only as an estimate, with the fps-dependent bias of table 1. At
   30 fps, label it a lower bound [I-sim].
2. Remove "force" for punches, or show it as a hypothetical. If kept, write it as
   "if your effective punch mass were 2.9 kg (Olympic boxers' mean, SD 2.0 kg), …", give a range,
   and add no newtons to totals [S: walilko2005; I].
3. Express kinetic energy of a segment as an estimate that inherits twice the relative speed
   error plus the de Leva mass-fraction error [S: deleva1996; I].

---

## 5. Forensic standards, translated into app requirements

### Findings

- **Daubert** asks whether the technique can be and has been tested; peer review and
  publication; its known or potential error rate; the existence and maintenance of standards
  controlling its operation; and general acceptance [S: daubert1993].
- **ISO/IEC 17025:2017.** Laboratory-developed methods shall be validated (7.2.2.1). Validation
  techniques include bias and precision against references, systematic assessment of influence
  factors, and robustness. Performance characteristics include range, accuracy, uncertainty,
  repeatability and bias (7.2.2.3). Records shall be retained (7.2.2.4), and a changed method
  must be re-validated where the change affects the original validation (7.2.2.2). Testing
  laboratories shall evaluate measurement uncertainty, by estimation where rigorous evaluation is
  impossible (7.6.3) [S: iso17025-2017].
- **GUM.** Combine standard uncertainties into u_c and report U = k·u_c with k "generally 2 to 3"
  (6.3.1). A quantity known only within bounds has u = (a₊ − a₋)/√12 (4.3.7) [S: gum2008].
- **ENFSI-BPM-DI-02 6.1** sets the minimum for a validated method: a defined environment, a class
  of inputs, a task, the process, rules against known tool flaws, and a set of examples covering
  the allowed sources. 6.2: identify all uncertainty components and estimate them from validation
  data. It also requires verified bit-identical copies, working copies and an audit trail
  [S: enfsi-bpm-di-02].
- **SWGDE photogrammetry v1.2.** Confirm the original or a bit-for-bit duplicate and work on
  copies; estimate imprecision and bias, or state the limitations; velocity needs a known,
  regular frame rate; uncertainty depends on pixels per unit length; results get independent
  review [S: swgde-photogrammetry].
- **Forensic gait.** The FSR code (FSR-C-137 issue 2) requires that known limitations be
  communicated before work starts (6.3.1). Even "standard" methods need internal validation
  (17.1.1). Validation steps run: end-user requirements, specification, risk assessment,
  acceptance criteria, plan, report, statement of completion (17.2.1) [S: fsr-c-137]. The Royal
  Society primer finds that video gait analysis has "no published and verified error rates",
  that ±5° "is perhaps the best that can be expected" for joint angles from video, and that
  viewpoint is "particularly important" [S: rs-primer2017].

### Requirements for BoxER [I, derived from the above]

| Forensic principle | BoxER requirement |
|---|---|
| Known error rate (Daubert); uncertainty (ISO 7.6, GUM) | Every displayed number carries its quantity class (8b) and a stated U (k = 2) from the validation report, or "no validated uncertainty". |
| Validation (ISO 7.2.2, FSR 17, ENFSI 6.1) | A versioned validation report per quantity × exercise × view × fps band, with acceptance criteria fixed beforehand. |
| Re-validation on change (ISO 7.2.2.2) | A changed model, filter, threshold or kernel invalidates the affected rows; CI refuses a release whose validation set has not been re-run. |
| Limitations disclosed first (FSR 6.3.1) | A limitations panel per quantity, shown before the first result. |
| Standards controlling operation (Daubert) | The measurement preconditions (fps, view, distance, visibility) are checked live. A measurement taken outside them is downgraded automatically. |
| Evidence integrity (SWGDE, ENFSI) | Optional "evidence mode": original capture or frames hashed (SHA-256), per-frame timestamps, app/model/filter versions, device, measured fps, exported as one bundle. A replay reproduces the numbers bit for bit. |
| Peer review / testability | Methods, fixtures and validation data published; every number reproducible from the bundle by a second implementation (section 9). |

---

## 6. Camera requirements

### Findings

- **Viewpoint.** The camera should be perpendicular to the plane of motion for 2D angles
  [S: rs-primer2017; dill2024; I-sim projection table]. For counting with MoveNet at 30 fps,
  diagonal (45°) views at 180–200 cm were best: squats 95.5% detection, MAE 0.05 reps; push-ups
  85.7%, MAE 0.29. Side views at 90 cm (squats 0%) and frontal views at 360 cm (push-ups 20%)
  were worst [S: oliosi2026].
- **Height and distance in validated set-ups.** About 1.2–1.3 m high and about 3.3 m away
  [S: stenum2021; lafayette2022]. SWGDE's height example asks for the subject visible head to toe
  and at least 25% of the image [S: swgde-photogrammetry].
- **Resolution** matters more than fps: quarter resolution was catastrophic in a markerless
  pipeline [S: emmerson2026].
- **Shutter and blur.** At 8 m/s a fist moves 27 mm in 1/300 s and 267 mm in 1/30 s [I, physics].
  Auto-exposure in dim rooms stretches exposure towards the frame interval, so blur, not fps,
  can bound punch tracking [I]. Rolling shutter skews fast limbs because rows are read at
  different times [I; no quantitative sports study found].
- **Phone slow motion as a reference.** iPhone 240 fps jump height vs force platform:
  ICC 0.997, bias 1.1 ± 0.5 cm [S: balsalobre2015]. iPhone sprint timing vs fully automatic
  timing: mean difference 0.000 s, SD 0.003 s at 120 fps and 0.001 s at 240 fps
  [S: johansen2022].

---

## 7. Validation methodology

- **Agreement, not correlation.** Use the bias and 95% limits of agreement (mean difference
  ± 1.96 SD), with confidence intervals. Use the repeated-measures and proportional-error
  variants when they apply [S: blandaltman1986; blandaltman1999].
- **ICC.** State the model, type and definition, and read the 95% CI: below 0.5 poor, 0.5–0.75
  moderate, 0.75–0.9 good, above 0.9 excellent [S: koo2016]. ICC(2,1) includes systematic error
  and ICC(3,1) excludes it [S: weir2005].
- **SEM and minimal detectable change.** The SEM gives the smallest real individual change
  [S: weir2005]. MDC95 = 1.96·√2·SEM [I: standard formula from the SEM]. Report typical error
  [S: hopkins2000].
- **Known-truth batteries.** Use synthetic signals with known noise [S: giakas1997], and report
  MAE, RMSE, bias, LoA and ICC with CIs, since the field often omits them [S: gong2026].

---

## 8. Proposal

### 8a. Error budget and minimum frame rate per quantity

U = current best literature estimate, to be replaced by BoxER's own validation. "Min fps" is
for the displayed class.

| Quantity | Best-case error (source) | 30 fps phone status | Min fps (movement) and reason |
|---|---|---|---|
| Rep count (squat, push-up, lunge) | MAE 0.05–0.29 reps/set at good placement; 1–5 at bad placement [S: oliosi2026] | Measured once BoxER validates its own counter | 15 fps: rep period ≥ 1 s, content ≲ 6–7 Hz by analogy with gait [S: winter2009; I] |
| Jumping jacks, arm circles | not found in literature | Estimate until validated | 20–30 fps: cadence ≈ 1–2 Hz, faster limbs [I] |
| Punch count | not found | Estimate until validated | 30 fps: ≥ 3 frames in a 100 ms extension [S: atha1985; I] |
| Plank hold time | dominated by state-detection hysteresis [I] | Measured (± one frame plus the gate's dwell) | 5–10 fps [I] |
| Phase/event timing | u = T/√12: 9.6 ms at 30 fps (max ±16.7) [S: gum2008; I]; gait events 0.02 s [S: stenum2021] | Measured, with u stated | fs ≥ 1/(√12·0.1·d) for u ≤ 10% of phase duration d: 29 fps for d = 100 ms, 3 fps for d = 1 s [I] |
| Punch duration | duration u = T/√6: 13.6 ms at 30 fps (≈14% of a 100 ms execution, 3% of a 405 ms delivery) [S: atha1985; stanley2018; I] | Estimate | 60 fps for ±7 ms [I] |
| Contact time (10–30 ms) | [S: mosler2024; atha1985] | Never (no contact in shadowboxing; below 30 fps resolution) | ≥ 240 fps and a target [I] |
| Sagittal knee/hip angle, side view | MAE 4–6°; RMSE 3.8–4.3° (running); MediaPipe squat 10.7° near side, 25.1° far side; forensic ±5° [S: stenum2021; washabaugh2022; gao2026; dill2024; rs-primer2017] | Measured on the near side within ±20° of perpendicular, with U ≈ ±10–20° (k = 2) until own validation | 15 fps for slow exercises: at an extreme θ̇ = 0, so the sampling error is ½θ̈(T/2)² ≈ 0.06° at 30 fps for a 2 s, 45° squat [I] |
| Extreme angles (depth, lockout) | signed angle-dependent error; static RMSE 15.5° [S: yue2026] | Estimate, with an explicit margin on thresholds (≥ 10°) | squat depth 15 fps; punch lockout 60 fps (elbow 650°/s moves ~10° in half a frame at 30 fps) [S: stanley2018; I] |
| Elbow/shoulder angle (guard, punch) | elbow AE 13.6–15.9°, RMS ≈ 22°; planar shoulder RMSE 9–11°; out-of-plane > 30° [S: lafayette2022; shrestha2026] | Indicative only | 30 fps [I] |
| Angular velocity | no validation found; peaks 600–1070°/s in punches [S: stanley2018; xu2024] | Squat/push-up: estimate. Punch peaks: indicative | Exercises 30 fps; punch peaks ≥ 120 fps (≥ 0.94 of peak for 80 ms pulses) [I-sim] |
| Linear speed, mean over a phase | 3D landmark RMSE 56 mm monocular [S: dill2024]; scale prior [I] | Estimate | 30 fps for exercises [I] |
| Peak punch speed | true 7–12 m/s [S: table 4]; at 30 fps reads 0.57–0.67 (80–100 ms pulse) [I-sim] | Never "measured". Estimate as a lower bound, with fps shown | ≥ 120 fps for ≤ 5% bias, 240 fps for ≤ 2% [I-sim]; plus a 2D side view or validated 3D |
| Acceleration | √6·σ·fs² noise (11 m/s² at 30 fps for σ = 5 mm); peak reads 0.47–0.60 at 30 fps [I]; poor ICC even in mocap [S: sinclair2013] | Never | not credible from monocular phone pose at any phone fps [I] |
| Derived force, impulse | m_eff 2.9 ± 2.0 kg; contact 14–30 ms [S: walilko2005; atha1985; mosler2024] | Never; hypothetical only | Not an fps problem: needs a force sensor (kHz) [S: finlay2023] |
| Segment kinetic energy, mechanical work | work acceptable at 50–100 Hz in 8-camera 200 Hz pipelines [S: emmerson2026]; KE error ≈ 2× speed error + mass-fraction error [S: deleva1996; I] | Estimate for exercises; indicative for punches | 50 fps external, 100 fps internal work [S: emmerson2026] |
| Power (W) | inherits speed, acceleration and mass errors [I] | Indicative only | as energy, plus filtering [I] |

### 8b. Never presented as measured from a 30 fps phone video

The following are never presented as measured [I, from sections 1–5]:

- Peak punch speed as a single number.
- Fist acceleration.
- Punch force, impulse, rate of force development, effective mass and contact time.
- Punch power in watts, and punch energy as "delivered".
- Any quantity built on monocular depth (z, world-landmark depth): reach in depth, the speed of
  straight punches thrown towards the camera, and frontal-view squat depth.
- Out-of-plane and rotational angles: forearm pronation, trunk rotation, hook path.
- Joints on the far side of the body.

**Labels.** Four classes, each shown as a badge beside the number, explained in a tooltip and
recorded in the export [I]:

- **Measured ±U**: validated in BoxER's own report for this exercise, view and fps band.
  Example: "knee 92° ± 12° (k = 2)".
- **Estimate (≈)**: a model output with its assumptions named. Example: "≈ 6.1 m/s, a lower
  bound at 30 fps; true peak likely 1.5× higher".
- **Indicative**: a trend or relative value with no unit claim. Example: "faster than your last
  set". Used for punch peaks, acceleration and power.
- **Hypothetical**: a "what if" calculation, never added to totals. Example: "if m_eff = 2.9 kg:
  ~1–5 kN".

### 8c. Validation protocol

The design follows FSR 17.2.1, ISO 7.2.2 and ENFSI 6.1. Acceptance criteria are written before
the data [S: fsr-c-137; iso17025-2017; enfsi-bpm-di-02].

- **V0 — known truth, in CI.** Run synthetic trajectories with analytic kinematics through the
  real kernel. Inject frame jitter, dropped frames, white and coloured landmark noise, and an fps
  sweep (15–240). Oracles: closed forms (section 9) and the published worked examples of the
  statistics. This proves the computation, not the accuracy against reality
  [S: giakas1997 design; I].
- **V1 — phone slow motion, the main reference.**
  1. Record each trial once at 240 fps, side view, with a 1 m calibration bar in the plane of
     motion.
  2. Decimate the same file to 120, 60, 30 and 15 fps. This isolates the frame-rate effect with
     identical optics and identical pose-model behaviour.
  3. Reference: fist and joint positions digitised manually at 240 fps by two raters
     (inter-rater ICC reported), scaled by analytical photogrammetry [S: swgde-photogrammetry].
     Phone high-speed validity: [S: balsalobre2015; johansen2022].
  4. A second phone at 30 fps, at 45°, measures the view effect.
- **V2 — instruments.** A goniometer at set static angles [S: yue2026 design]. A wrist IMU for
  air-punch speed [S: kimm2015]. Rep counts by two blinded raters [S: oliosi2026]. Optionally a
  marker lab.
- **Design** [I, sized after the cited studies with n = 15–44]: ≥ 20 participants, 5 reps or
  punches per condition. Conditions: view (0°, 30°, 45°), distance (2 m, 3 m, 4 m), light (bright,
  dim), clothing (fitted, loose), and fps (15–240). A retest after ≥ 1 week.
- **Statistics per quantity, condition and fps.** Bias and 95% LoA with CIs (repeated-measures
  form), ICC(2,1) absolute agreement with CI, MAE, RMSE, proportional bias, SEM, MDC95 and
  detection-failure rate [S: blandaltman1999; koo2016; weir2005; hopkins2000; yue2026].
- **Outputs.** Validation plan, raw data, report, statement of completion and limitations list,
  all versioned. The kernel and model versions are pinned. A change triggers re-validation of
  the affected rows (ISO 7.2.2.2), and the app reads its U values from the report, never from
  hand-typed constants [S: iso17025-2017; I].

### 8d. Camera guidance for users

All points are [I] unless marked.

1. **Frame rate.** Use 60 fps if the device offers it. BoxER shows the measured fps and refuses
   punch-speed estimates below 30 fps and timing claims below 24 fps.
2. **Placement for angles** (squat depth, push-up line, lockout). Side view, perpendicular to the
   movement within ±20° (geometry error ≤ 3° [I-sim]). Camera at hip to chest height
   (1.0–1.3 m) [S: stenum2021; lafayette2022], 2–3.5 m away, whole body in frame and filling
   ≥ 50% of the frame height (SWGDE's minimum example is 25% [S: swgde-photogrammetry]).
3. **Placement for counting only.** A diagonal (45°) view at about 1.8–2 m is best; avoid 90 cm
   and far frontal placements [S: oliosi2026].
4. **Placement for punches.** Side-on to the punch line for straights. Hooks and uppercuts are
   out of plane and stay "indicative".
5. **Light.** Bright, even, front light so that exposure is short (≤ 1/250 s). Avoid backlight.
   Wear fitted clothing that contrasts with the background [S: rs-primer2017 on clothing; I].
6. **Mounting.** Landscape, tripod, level. No zoom, no 0.5× ultra-wide (lens distortion), and
   electronic stabilisation off. One person in frame.
7. **Reference recording.** For a validation or evidence session, record 240 fps slow motion with
   a known-length object in the plane of motion [S: balsalobre2015; swgde-photogrammetry].

---

## 9. Hosting the measurement science in algoglyph

algoglyph, BoxER's sibling project for algorithms, already runs computations as **runtime capabilities** (ADR 0013,
rule `project.capability-contract`, `docs/ARCHITECTURE.md#runtime-capabilities`). Each one has:

- one typed, versioned contract in `crates/algoglyph-kernels/src/<capability>/`: `CAPABILITY_ID`,
  `CONTRACT_VERSION`, limits as constants, `RULES` as data, a `Reason` refusal enum, `validate`,
  `handle` and `respond`, with the shared envelope in `contract.rs`;
- an `impl Capability` registered in `Registry::builtin` (`crates/algoglyph-runtime`), exposed as
  Rust, Rhai, HTTP (`POST /capabilities/<id>/invoke`), MCP (stdio, `structuredContent` checked
  against `outputSchema`) and wasm for the plate;
- a reference request and its native output under `crates/algoglyph-kernels/fixtures/<name>/`,
  reproduced byte for byte by the wasm build;
- a catalogue entry naming `capability:` and a plate `#/p/<entry>`;
- an entry in the published manifest `public/capabilities.json` (schema
  `algoglyph.capabilities/v1`).

`algoglyph.filter.one-euro` (contract v1) exists already. BoxER would call these capabilities
(the kernel crate by pinned git revision, as the ARCHITECTURE notes for `one_euro`) and cite each
number with `{capability id, contract_version, fixture hash}` instead of keeping its own copies.
The proposals below follow that format. All are [I], designs and not existing code.

| # | Capability id (contract v1) | Input → output | Reproduces | Test oracle | Plate |
|---|---|---|---|---|---|
| 1 | `algoglyph.sampling.peak-recovery` | pulse {shape: hann/asym, width_ms, peak}, fs list, estimator {central, backward, sinc}, phases n, seed → per fs: ratio mean/p5/max, peak-time error RMS | Table 1 (sim.py); Hamill 1997 sinc reconstruction; Whiting 1988 timing | analytic: central difference = mean speed over 2T, so ratio ≤ 1 without a filter; ratio → 1 as fs → ∞; fixture = sim.py output at seed 20261208 | `#/p/peak-vs-fps`: sliders for width and fps, sample ticks over the true curve |
| 2 | `algoglyph.signal.derivative-noise` | σ, fs, stencil {central, 5-point, 2nd-diff} → SD(v), SD(a); Monte Carlo check | closed forms σ·fs/√2, √6·σ·fs² | closed form vs 10⁵-draw Monte Carlo within its 99% CI; exact at fixture | `#/p/derivative-noise`: noise band growing with fps |
| 3 | `algoglyph.filter.response` (uses the existing one-euro kernel) | filter {one-euro params / butterworth}, test signal {step, ramp, Hann pulse}, fs → lag, overshoot, peak-speed ratio | lag τ = 1/(2π f_c) for β = 0 [casiez2012]; the speed-overshoot finding of §2 | β = 0 ramp lag equals τ to 1e-9 after the transient; fixture reproduces sim.py's One Euro rows | extends `#/p/one-euro-filter`: lag and overshoot readouts |
| 4 | `algoglyph.filter.butterworth` | samples, fs, f_c, order, passes {1, 2}, cutoff-correction on/off → filtered series, effective −3 dB | zero-lag dual pass [robertson2003] | coefficients and outputs equal to a reference (`scipy.signal.butter` + `filtfilt`) fixture; −3 dB point at f_c within 0.1% with correction | `#/p/butterworth`: magnitude response, one vs two passes |
| 5 | `algoglyph.filter.cutoff-select` | samples, fs, method {winter-residual, yu1999, challis1999}, range → chosen f_c, residual curve | Winter 2009 residual analysis; Yu 1999; Challis 1999 | known-truth battery in the manner of giakas1997: chosen f_c within the stated band of the true optimum; Yu 1999's regression reproduced on its stated inputs | `#/p/cutoff-select`: residual curve with the knee marked |
| 6 | `algoglyph.geometry.projected-angle` | included angle, segment lean, camera yaw, (pitch) → projected angle, error | §3 projection table (sim_angle.py) | analytic: error 0 at yaw 0; 90° with one vertical and one horizontal segment is invariant; fixture equals sim_angle.py | `#/p/camera-angle`: rotate a virtual camera around a squat |
| 7 | `algoglyph.stats.agreement` | paired series (optionally subject ids) → bias, LoA with CIs (plain and repeated measures), MAE, RMSE, ICC(2,1)/(3,1) with CI, SEM, MDC95 | Bland & Altman 1986/1999; Koo & Li 2016; Weir 2005 | the published worked examples (Bland & Altman 1986 data; an ICC textbook example) transcribed into fixtures; a cross-check against an R `irr`/`blandr` run stored as a fixture | `#/p/bland-altman`: plot with LoA, CI whiskers and an ICC gauge |
| 8 | `algoglyph.metrology.uncertainty` | components [{name, kind: A(sd, n) or B(rectangular half-width or normal u), sensitivity c}], k → u_c, U, budget table | GUM 4.3.7, 5.1, 6.3 | GUM's own worked examples (Annex H) as fixtures; rectangular u = a/√3 exact | `#/p/uncertainty-budget`: stacked contributions to U |
| 9 | `algoglyph.timing.frame-quantisation` | timestamps (ms) → measured fps, jitter, dropped frames, u(event) = T/√12, u(duration) = T/√6 | GUM 4.3.7 applied to frame timing; SWGDE's regular frame-rate requirement | uniform timestamps give exact T/√12; injected drops detected exactly | `#/p/frame-timing`: timeline of frames with gaps |

Each capability's fixture is generated by the script named in its row, from this dossier's
seeds. Each catalogue entry cites the `sources.json` ids, so the dossier, the plates and BoxER's
labels trace back to one evidence set. BoxER's validation report (8c) then reads its U values
from `algoglyph.stats.agreement` and `algoglyph.metrology.uncertainty` outputs stored with the
validation data.

---

## 10. Gaps (searched, not found)

- No peer-reviewed validation of fist or wrist **speed** from monocular MediaPipe/BlazePose
  against a reference. Searched Europe PMC and the web.
- No study of peak-speed error versus frame rate for punches. Table 1 is a simulation.
- No quantitative study of rolling-shutter error in sports kinematics.
- ENFSI publishes no photogrammetry manual. ENFSI-BPM-DI-02 (enhancement) and DI-01 (facial
  comparison) exist, and DI-02's validation and uncertainty sections are the applicable parts.
- A reference to a "Chartered Society of Physiotherapy" gait code: the gait code was written by the
  Chartered Society of Forensic Sciences with the College of Podiatry [S: fsr-c-137]. FSR-C-137
  issue 2 now redirects on gov.uk. The statutory FSR Code of Practice (v2, 2025) may supersede it;
  this was not checked in detail.
- Winter's harmonic figures were read only as quoted by others, and Smith 2000's newton values
  only from abstract summaries (consistent with finlay2023's citation of 3722–4800 N).
