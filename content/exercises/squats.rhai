// Squats (ADR 0012, I042): one frame of the analyser, run by the kernel's Rhai engine.
//
// Reads the signals of content/exercises/squats.json (src/analysis/squats.ts computes them from
// the pose: the knee angle and confidence of the leg seen better and of the other, the hips'
// height and the torso's in the picture, and how far one foot is ahead of the other), the
// thresholds it names (content/thresholds/), its own state, and `t`, the frame's time in ms.
// Reports through the kernel: count_rep(depth, duration), count_partial(), name_fault(name),
// show(gauge, value) and show_phase(phase). Numbers live in the threshold files, never here.

// Lying down (a plank) is not a squat, whatever the knees do; a guessed knee counts nothing.
if present == 1 && !(tilt >= PLANK_TILT) && !(kneeSeen < LEG_VISIBILITY) {
    // A squat is never completed across a stretch nobody saw: push-ups, or a walk out of view.
    if t - lastSeen > SQUAT_GAP {
        primed = false;
        phase = "unknown";
    }
    lastSeen = t;
    if primed {
        ema += SQUAT_SMOOTHING * (knee - ema);
    } else {
        ema = knee;
        primed = true;
    }
    standing = false;
    if phase == "unknown" {
        standing = ema >= SQUAT_UP;
    } else {
        if !seenMin || ema < minKnee {
            minKnee = ema;
            seenMin = true;
        }
        if hipY > low {
            low = hipY;
        }
        if ema <= SQUAT_SHALLOW {
            bent += 1;
            // One knee bent and the other, seen well, straight: a step, a run, a stretch.
            if otherSeen >= OTHER_LEG_VISIBILITY
                && ((knee <= SQUAT_SHALLOW && otherKnee > SQUAT_SHALLOW)
                    || (otherKnee <= SQUAT_SHALLOW && knee > SQUAT_SHALLOW)) {
                oneLeg += 1;
            }
            // One foot ahead of the other: a lunge, also when its far leg is seen too badly for
            // the lunge analyser to count it.
            if stride >= LUNGE_SPLIT {
                split += 1;
            }
        }
        if phase == "up" && ema <= SQUAT_DOWN {
            phase = "down";
        } else if ema >= SQUAT_UP {
            // Down from the top and up again: someone who sat down and stretched the legs stays
            // low.
            level = if topY > hipY { topY } else { hipY };
            fall = (low - level) / topTorso;
            need = if phase == "down" { SQUAT_DROP } else { SQUAT_DROP_SHALLOW };
            most = if oneLeg > split { oneLeg } else { split };
            squat = most + most <= bent && t - repStart <= SQUAT_MAX_MS && fall >= need;
            if squat && phase == "down" {
                count_rep(minKnee, t - repStart);
            } else if squat && minKnee <= SQUAT_SHALLOW {
                count_partial();
                name_fault("shallowSquat");
            }
            standing = true;
        }
    }
    if standing {
        // The next squat is measured from here.
        phase = "up";
        seenMin = false;
        bent = 0;
        oneLeg = 0;
        split = 0;
        topY = hipY;
        topTorso = torso;
        low = hipY;
        repStart = t;
    }
}
if primed {
    show("kneeAngle", ema);
}
show_phase(phase);
