// The push-up cycle machine (src/analysis/pushups.ts) as a Rhai script, for the ADR 0012 spike.
// Inputs per frame: gate, elbow, has_line, line, sign, t. State: phase, primed, ema, min_e,
// min_l, l_sign, start. Constants: UP, DOWN, SHALLOW, LINE, ALPHA. Returns the event code.
ev = 0;
if gate < 1.0 {
    phase = 0;
    primed = false;
    ema = 0.0;
    min_e = 180.0;
    min_l = 180.0;
    l_sign = 0.0;
    start = 0.0;
} else {
    if primed { ema += ALPHA * (elbow - ema); } else { ema = elbow; primed = true; }
    if phase == 0 {
        if ema >= UP { phase = 1; }
        start = t;
    } else {
        if ema < min_e { min_e = ema; }
        if has_line >= 1.0 && line < min_l { min_l = line; l_sign = sign; }
        if phase == 1 && ema <= DOWN {
            phase = 2;
        } else if ema >= UP {
            if phase == 2 {
                ev = 1;
                if min_l < LINE { ev = if l_sign > 0.0 { 2 } else { 3 }; }
            } else if min_e <= SHALLOW {
                ev = 4;
            }
            phase = 1;
            min_e = 180.0;
            min_l = 180.0;
            start = t;
        }
    }
}
ev
