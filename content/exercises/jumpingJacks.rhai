// Jumping jacks (ADR 0012, I045): one frame of the analyser, run by the kernel's Rhai engine.
//
// Reads the signals of content/exercises/jumpingJacks.json (src/analysis/jumpingJacks.ts
// computes them from the pose: each arm's elevation from hanging down and the confidence of its
// worst joint, the confidence of the worst of the hips and ankles, the hip width, and how far the
// ankles are apart along the hip line), the thresholds it names (content/thresholds/), its own
// state, and `t`, the frame's time in ms. Reports through the kernel: count_rep(arms, duration),
// count_partial(), name_fault(name), show(gauge, value) and show_phase(phase). Numbers live in
// the threshold files, never here.

// Lying down (a plank) is no jack: the body is lost and the next jack starts from closed.
if present == 1 && !(tilt >= PLANK_TILT) {
    // A joint lost for a picture or two does not end the jack; a longer gap does.
    if !seen || t - lastT > POSE_GAP {
        phase = "unknown";
        held = false;
    }
    // The lower of the arms seen: one arm up is no jack.
    lifted = true;
    if leftSeen >= ARM_VISIBILITY && rightSeen >= ARM_VISIBILITY {
        lift = if leftArm < rightArm { leftArm } else { rightArm };
    } else if leftSeen >= ARM_VISIBILITY {
        lift = leftArm;
    } else if rightSeen >= ARM_VISIBILITY {
        lift = rightArm;
    } else {
        lifted = false;
    }
    // Without the legs (a camera at a desk) nothing is judged, and what was shown stays.
    if lifted && legsSeen >= LEG_VISIBILITY && hips > 0 {
        seen = true;
        lastT = t;
        held = true;
        arms = lift;
        feet = across / hips;
        closed = arms <= JACK_ARMS_DOWN && feet <= JACK_FEET_CLOSED;
        begin = false;
        if t - repStart > JACK_MAX_MS {
            phase = "unknown";
        }
        if phase == "unknown" {
            begin = closed;
        } else {
            if arms > maxArms {
                maxArms = arms;
            }
            if feet > maxFeet {
                maxFeet = feet;
            }
            if phase == "in" && arms >= JACK_ARMS_UP && feet >= JACK_FEET_OPEN {
                phase = "out";
            }
            if closed {
                if phase == "out" {
                    count_rep(maxArms, t - repStart);
                } else if maxArms >= JACK_ARMS_HALF && maxFeet > JACK_FEET_CLOSED {
                    // Arms raised with the feet together (a stretch) are no attempt at a jack.
                    count_partial();
                    if maxArms < JACK_ARMS_UP {
                        name_fault("armsLow");
                    }
                    if maxFeet < JACK_FEET_OPEN {
                        name_fault("feetNarrow");
                    }
                }
                begin = true;
            }
        }
        if begin {
            // The next jack is measured from here.
            phase = "in";
            maxArms = 0;
            maxFeet = 0;
            repStart = t;
        }
    }
} else {
    phase = "unknown";
    held = false;
}
if held {
    show("arms", arms);
    show("feet", feet);
}
show_phase(phase);
