"""Reproducible inference simulations for the dossier (pure Python, seeded).
A: peak speed/acceleration attenuation and peak timing error vs frame rate for a Hann speed pulse.
B: the same through BoxER's One Euro defaults (minCutoff 1.5 Hz, beta 10, dCutoff 1 Hz).
C: derivative noise amplification (closed form).
D: projected planar angle error vs camera yaw.
"""
import math, random
random.seed(20261208)

def hann_pos(t, D, vp):
    # speed v(t) = vp*sin^2(pi t/D) on [0,D]; position = integral
    if t <= 0: return 0.0
    if t >= D: return vp * D / 2
    return vp * (t / 2 - D / (4 * math.pi) * math.sin(2 * math.pi * t / D))

def hann_acc_peak(D, vp):
    return vp * math.pi / D  # max of d/dt vp sin^2(pi t/D) = vp*pi/D

def sample(D, vp, fs, phase):
    T = 1 / fs
    ts = [phase * T + k * T - 0.2 for k in range(int((D + 0.4) * fs) + 3)]
    return ts, [hann_pos(t, D, vp) for t in ts]

def central_speed(ts, xs):
    out = []
    for k in range(1, len(xs) - 1):
        out.append((ts[k], (xs[k + 1] - xs[k - 1]) / (ts[k + 1] - ts[k - 1])))
    return out

def backward_speed(ts, xs):
    return [(ts[k], (xs[k] - xs[k - 1]) / (ts[k] - ts[k - 1])) for k in range(1, len(xs))]

def second_diff(ts, xs):
    T = ts[1] - ts[0]
    return [(ts[k], (xs[k + 1] - 2 * xs[k] + xs[k - 1]) / T ** 2) for k in range(1, len(xs) - 1)]

def one_euro(ts, xs, minc=1.5, beta=10.0, dc=1.0):
    alpha = lambda f, dt: 1 / (1 + (1 / (2 * math.pi * f)) / dt)
    x = xs[0]; dx = 0.0; out = [x]
    for k in range(1, len(xs)):
        dt = ts[k] - ts[k - 1]
        dx += alpha(dc, dt) * ((xs[k] - x) / dt - dx)
        x += alpha(minc + beta * abs(dx), dt) * (xs[k] - x)
        out.append(x)
    return out

def stats(vals):
    vals = sorted(vals); n = len(vals)
    return sum(vals) / n, vals[int(0.05 * n)], vals[-1]

def run_A(scale=1.0, filt=None, label=""):
    print(f"\n## A{label}: peak ratio (estimated/true), mean | 5th pct ; peak-time error RMS ms")
    print("D_ms  fs  | v_central mean p5 | v_backward mean p5 | t_err_rms_ms | a_2nd mean p5")
    for D in (0.08, 0.10, 0.15, 0.20, 0.30, 1.0):
        vp = 8.0 * scale
        for fs in (15, 20, 30, 60, 120, 240):
            rc, rb, te, ra = [], [], [], []
            for _ in range(400):
                ph = random.random()
                ts, xs = sample(D, vp, fs, ph)
                if filt: xs = filt(ts, xs)
                c = central_speed(ts, xs); b = backward_speed(ts, xs); a = second_diff(ts, xs)
                tc, vc = max(c, key=lambda p: p[1])
                rc.append(vc / vp); rb.append(max(v for _, v in b) / vp)
                te.append((tc - D / 2) * 1000)
                ra.append(max(v for _, v in a) / hann_acc_peak(D, vp))
            mc, pc, _ = stats(rc); mb, pb, _ = stats(rb); ma, pa, _ = stats(ra)
            rms = math.sqrt(sum(e * e for e in te) / len(te))
            print(f"{int(D*1000):4d} {fs:4d} | {mc:5.3f} {pc:5.3f} | {mb:5.3f} {pb:5.3f} | {rms:6.1f} | {ma:5.3f} {pa:5.3f}")

run_A()
# B: One Euro on image-normalised units: assume 1 unit ~ 2.25 m (a 1.8 m person filling ~0.8 of frame height)
U = 1 / 2.25
run_A(scale=U, filt=one_euro, label=" (One Euro minCutoff 1.5 beta 10 dCutoff 1, image units)")
run_A(scale=1.0, filt=one_euro, label=" (One Euro same params on world metres)")

print("\n## C: noise amplification, white position noise sigma (mm) -> central-difference speed SD (m/s), 2nd-diff accel SD (m/s^2)")
for sig_mm in (2, 5, 10):
    s = sig_mm / 1000
    row = []
    for fs in (15, 30, 60, 120, 240):
        row.append(f"fs={fs}: v {s*fs/math.sqrt(2):.3f}  a {math.sqrt(6)*s*fs*fs:.1f}")
    print(f"sigma={sig_mm} mm | " + " | ".join(row))

print("\n## D: projected angle error vs camera yaw (rotation about the vertical axis), planar joint")
def proj_angle(a_deg, b_deg, phi_deg):
    # segments in the motion plane, directions measured from vertical (down = 0), horizontal compressed by cos(phi)
    phi = math.radians(phi_deg)
    def vec(d):
        d = math.radians(d); return (math.sin(d) * math.cos(phi), math.cos(d))
    u, v = vec(a_deg), vec(b_deg)
    dot = u[0]*v[0] + u[1]*v[1]
    return math.degrees(math.acos(dot / math.hypot(*u) / math.hypot(*v)))
cases = {"knee 90 (thigh horizontal, shank vertical)": (90+180, 0), "knee 135 (squat 45 flexion)": (180+45, 0),
         "elbow 90 (upper arm vertical, forearm horizontal)": (180, 90), "trunk-thigh 120": (180-30, 90)}
# interpret: angle between segment directions u and v (true angle computed at phi=0)
for name, (a, b) in cases.items():
    true = proj_angle(a, b, 0)
    print(name, "true", round(true, 1), "|", " ".join(f"yaw{p}:{proj_angle(a,b,p)-true:+.1f}" for p in (10, 20, 30, 45, 60)))

print("\n## E: frame quantisation of event times: u = T/sqrt(12) per event, duration u = T/sqrt(6)")
for fs in (15, 30, 60, 120, 240):
    T = 1000 / fs
    print(f"fs={fs}: frame {T:.1f} ms, event u {T/math.sqrt(12):.1f} ms, duration u {T/math.sqrt(6):.1f} ms, max error event +-{T/2:.1f} ms")

print("\n## F: first-order low-pass (One Euro at rest) lag tau = 1/(2 pi fc)")
for fc in (1.0, 1.5, 3, 6, 10, 21.5):
    print(f"fc={fc} Hz: tau {1000/(2*math.pi*fc):.0f} ms, amplitude at 2 Hz {1/math.sqrt(1+(2/fc)**2):.2f}, at 5 Hz {1/math.sqrt(1+(5/fc)**2):.2f}")
