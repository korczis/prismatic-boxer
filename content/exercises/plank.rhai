// The plank (ADR 0012, I046): one frame of the timer, run by the kernel's Rhai engine.
//
// Reads the signals of content/exercises/plank.json (src/analysis/plank.ts computes them from
// the pose: the torso's tilt, the better-seen arm's confidence, whether it carries the body and
// rests on the forearm, its elbow angle, the shoulder-hip-ankle line and which side it bends
// to, the better-seen knee's angle and height over its ankle, and whether a new set restarts the
// hold), the thresholds it names (content/thresholds/), its own state, and `t`, the frame's time
// in ms. Reports through the kernel: count_rep(heldMs, 0) for every whole second held,
// name_fault(name), show(gauge, value) and show_phase(phase). Numbers live in the threshold
// files, never here.

// A new set: the unbroken hold and its whole seconds start from nothing.
if restart == 1 {
    heldMs = floor(heldMs / SECOND) * SECOND;
    runMs = 0;
}
if present == 1 {
    // Not lying, or nobody seen for a while: the hold stops and no gap is credited.
    if tilt < PLANK_TILT || !began || t - prevT > POSE_GAP {
        eHas = false;
        kHas = false;
        forget("elbows");
        sinceSet = false;
        runMs = 0;
        holding = false;
        hasLine = false;
        quiet = false;
        onForearm = false;
        settled = false;
        offSet = false;
        brokenSet = false;
        named = false;
    }
    if tilt >= PLANK_TILT {
        dt = 0;
        if sinceSet {
            dt = t - prevT;
        } else {
            sinceSet = true;
            sinceT = t;
        }
        prevT = t;
        began = true;
        onForearm = forearm == 1;
        // The elbow angle, smoothed for the time since its last picture.
        gap = t - eT;
        if gap < 0 {
            gap = 0;
        }
        if eHas {
            k = 1 - (1 - PLANK_ELBOW_SMOOTHING) ** (gap / SMOOTHING_FRAME_MS);
            eV += k * (elbow - eV);
        } else {
            eV = elbow;
            eHas = true;
        }
        eT = t;
        // Elbows still over the window tell a hold from push-ups; a stretch that turns still
        // began with the window, and the time held and the faults then are where it counts from.
        keep("elbows", "t", t, "a", eV, "held", heldMs, "sag", sag, "pike", pike);
        forget_before("elbows", t - PLANK_STILL_MS);
        quietNow = t - sinceT >= PLANK_STILL_MS
            && quantile("elbows", "a", 1 - PLANK_STILL_TRIM)
                - quantile("elbows", "a", PLANK_STILL_TRIM) <= PLANK_STILL_RANGE;
        if quietNow && !quiet {
            fromHeld = first("elbows", "held");
            fromSag = first("elbows", "sag");
            fromPike = first("elbows", "pike");
        }
        quiet = quietNow;
        hasLine = lineSeen == 1;
        lineV = line;
        // Carried by the arms and off the knees: a knee bent and as low as its ankle rests on
        // the floor, judged smoothed and only when the arms carry.
        carried = armSeen >= LINE_VISIBILITY && supports == 1;
        if carried && kneeSeen == 1 {
            gap = t - kT;
            if gap < 0 {
                gap = 0;
            }
            if kHas {
                k = 1 - (1 - PLANK_KNEE_SMOOTHING) ** (gap / SMOOTHING_FRAME_MS);
                kA += k * (kneeAngle - kA);
                kH += k * (kneeHeight - kH);
            } else {
                kA = kneeAngle;
                kH = kneeHeight;
                kHas = true;
            }
            kT = t;
            if kH < PLANK_KNEE_LOW && kA < PLANK_KNEES {
                carried = false;
            }
        }
        if hasLine && carried && line >= PLANK_LINE {
            before = floor(heldMs / SECOND);
            heldMs += dt;
            runMs += dt;
            if runMs >= PLANK_GRACE {
                settled = true;
            }
            holding = true;
            offSet = false;
            brokenSet = false;
            named = false;
            if floor(heldMs / SECOND) > before {
                count_rep(heldMs, 0);
            }
        } else {
            holding = false;
            if !offSet {
                offSet = true;
                offT = t;
            }
            if t - offT >= PLANK_GRACE {
                runMs = 0;
                if !carried {
                    settled = false;
                }
            }
            if !hasLine || !carried {
                brokenSet = false;
            } else {
                if !brokenSet {
                    brokenSet = true;
                    brokenT = t;
                }
                // A break is a fault once the line has held, once per break: a wobble is not a
                // sag, and the way into a plank is no fault.
                if settled && !named && t - brokenT >= PLANK_GRACE {
                    named = true;
                    if lineSign > 0 {
                        sag += 1;
                        name_fault("plankSag");
                    } else {
                        pike += 1;
                        name_fault("plankPike");
                    }
                }
            }
        }
    }
} else {
    // A picture or two without the person is a dropout; a longer gap ends the hold above.
    holding = false;
}
if hasLine {
    show("bodyLine", lineV);
}
show("heldMs", heldMs);
show("runMs", runMs);
if onForearm {
    show("forearm", 1);
} else {
    show("forearm", 0);
}
show("fromHeld", fromHeld);
show("fromSag", fromSag);
show("fromPike", fromPike);
still = quiet && heldMs - fromHeld >= PLANK_PROOF;
if holding && still {
    show_phase("stillHold");
} else if holding {
    show_phase("hold");
} else if still {
    show_phase("still");
} else {
    show_phase("rest");
}
