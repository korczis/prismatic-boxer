// Lunges (ADR 0012, I044): one frame of the analyser, run by the kernel's Rhai engine.
//
// Reads the signals of content/exercises/lunges.json (src/analysis/lunges.ts computes them from
// the pose: each knee's angle and the confidence of its leg's worst joint, which leg is in front,
// the rear knee's height over the floor, the hips' height, how much of the hip line lies across
// the picture, how far one foot is ahead of the other, the front knee ahead of its ankle and
// inside its hip-ankle line, and the torso's lean), the thresholds it names
// (content/thresholds/), its own state, its window, and `t`, the frame's time in ms. Reports
// through the kernel: count_rep(depth, duration), count_partial(), name_fault(name),
// show(gauge, value) and show_phase(phase); the gauge `front` is 1 for the left leg in front, 0
// for the right. Numbers live in the threshold files, never here.

// Lying down (a plank) is no lunge: the legs are lost and the next lunge starts standing.
if present == 1 && !(tilt >= PLANK_TILT) {
    // A leg lost for a picture or two does not end the lunge; a longer gap does.
    if !seen || t - lastT > POSE_GAP {
        phase = "unknown";
        hasFront = false;
        primed = false;
    }
    if !(leftSeen < LEG_VISIBILITY) && !(rightSeen < LEG_VISIBILITY) {
        dt = t - lastT;
        if !seen || dt > POSE_GAP {
            dt = POSE_GAP;
        }
        seen = true;
        lastT = t;
        // Each knee smoothed by the time that passed, not by the picture.
        gap = t - kneeT;
        if gap < 0 {
            gap = 0;
        }
        if primed {
            kL += (1 - (1 - LUNGE_SMOOTHING) ** (gap / SMOOTHING_FRAME_MS)) * (leftKnee - kL);
            kR += (1 - (1 - LUNGE_SMOOTHING) ** (gap / SMOOTHING_FRAME_MS)) * (rightKnee - kR);
        } else {
            kL = leftKnee;
            kR = rightKnee;
            primed = true;
        }
        kneeT = t;
        straight = kL >= LUNGE_UP && kR >= LUNGE_UP;
        if t - repStart > LUNGE_MAX_MS {
            phase = "unknown";
        }
        begin = false;
        if phase == "unknown" {
            begin = straight;
        } else {
            frontKnee = if frontLeft == 1 { kL } else { kR };
            if !seenMin || frontKnee < minFront {
                minFront = frontKnee;
                seenMin = true;
            }
            // Lowered in a split stance: a walk splits the feet too, but keeps the hips up.
            low = frontKnee <= LUNGE_SHALLOW && split >= LUNGE_SPLIT && height <= LUNGE_HIPS;
            if low {
                lowMs += dt;
            }
            if phase == "up" && low && lowMs >= LUNGE_LOW_MS && frontKnee <= LUNGE_DOWN
                && drop <= LUNGE_KNEE_DROP {
                phase = "down";
                hasFront = true;
                frontIsLeft = frontLeft == 1;
            }
            down = phase == "down";
            // Form is judged at the bottom only: early in the step the stride is short and the
            // knee always sits ahead of the ankle. Caving in is read facing the camera only.
            if down && frontKnee <= LUNGE_DOWN {
                caved = if facing >= LUNGE_FACING { valgus } else { 0 };
                keep("bottom", "t", t, "knee", frontKnee, "ahead", ahead, "valgus", caved,
                    "lean", lean);
            }
            if straight {
                if down {
                    count_rep(minFront, t - repStart);
                    // The median over the deeper half of the bottom.
                    deep = quantile("bottom", "knee", MEDIAN);
                    if quantile_where("bottom", "ahead", "knee", deep, MEDIAN) > LUNGE_KNEE_AHEAD {
                        name_fault("kneeForward");
                    }
                    if quantile_where("bottom", "valgus", "knee", deep, MEDIAN) > LUNGE_VALGUS {
                        name_fault("kneeValgus");
                    }
                    if quantile_where("bottom", "lean", "knee", deep, MEDIAN) > LUNGE_LEAN {
                        name_fault("torsoLean");
                    }
                } else if lowMs >= LUNGE_LOW_MS {
                    count_partial();
                    name_fault("lungeShallow");
                }
                begin = true;
            }
        }
        if begin {
            // Standing: a new lunge may begin.
            phase = "up";
            hasFront = false;
            seenMin = false;
            lowMs = 0;
            forget("bottom");
            repStart = t;
        }
    }
} else {
    phase = "unknown";
    hasFront = false;
    primed = false;
}
if primed {
    show("kneeLeft", kL);
    show("kneeRight", kR);
}
if hasFront && frontIsLeft {
    show("front", 1);
} else if hasFront {
    show("front", 0);
}
show_phase(phase);
