// Push-ups (ADR 0012): one frame of the analyser, run by the kernel's Rhai engine.
//
// Reads the signals of content/exercises/pushups.json (src/analysis/pushups.ts computes them),
// the thresholds it names (content/thresholds/), its own state, and `t`, the frame's time in
// ms. Reports through the kernel: count_rep(depth, duration), count_partial(), name_fault(name),
// show(gauge, value) and show_phase(phase). Numbers live in the threshold files, never here.

if present < 1 || tilt < PLANK_TILT || armVisibility < LINE_VISIBILITY {
    // Nobody in a plank, or the arm is guessed.
    tracked = false;
    resting = false;
} else if forearm < 1 {
    tracked = true;
    resting = false;
} else {
    // Going down to the forearms and back up bends the elbows like a push-up; held there, it is
    // a plank's change of arms.
    if !resting {
        restingSince = t;
        resting = true;
    }
    tracked = t - restingSince < FOREARM_HOLD;
}

if !tracked {
    // A rep is never completed across what was not a push-up or was not seen: the cycle starts
    // over from the locked-out arms.
    phase = "unknown";
    primed = false;
    seenMin = false;
    seenLine = false;
} else {
    if primed {
        ema += PUSHUP_SMOOTHING * (elbow - ema);
    } else {
        ema = elbow;
        primed = true;
    }
    show("elbowAngle", ema);
    if lineSign != 0 {
        show("bodyLine", line);
    }
    if phase == "unknown" {
        if ema >= PUSHUP_UP {
            phase = "up";
        }
        start = t;
    } else {
        if !seenMin || ema < minElbow {
            minElbow = ema;
            seenMin = true;
        }
        if lineSign != 0 && (!seenLine || line < minLine) {
            minLine = line;
            lineSignAtMin = lineSign;
            seenLine = true;
        }
        if phase == "up" && ema <= PUSHUP_DOWN {
            phase = "down";
        } else if ema >= PUSHUP_UP {
            if phase == "down" {
                count_rep(minElbow, t - start);
                if seenLine && minLine < PUSHUP_LINE {
                    // Hips below the shoulder-ankle line sag, above it they pike.
                    if lineSignAtMin > 0 {
                        name_fault("hipsSag");
                    } else {
                        name_fault("hipsPike");
                    }
                }
            } else if minElbow <= PUSHUP_SHALLOW {
                count_partial();
                name_fault("shallow");
            }
            phase = "up";
            seenMin = false;
            seenLine = false;
            start = t;
        }
    }
}
show_phase(phase);
