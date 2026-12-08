"""D': included knee angle seen by a camera yawed by phi about the vertical axis (2D projection,
orthographic). Shank leans forward by `lean` deg from vertical; thigh direction set by the included angle."""
import math
def proj(theta, lean, phi):
    p = math.radians(phi)
    # directions from the knee, angles from the downward vertical, in the sagittal plane
    shank = math.radians(lean)                 # knee -> ankle, leaning
    thigh = shank + math.radians(theta)  # knee -> hip, included angle theta
    def v(a): return (math.sin(a) * math.cos(p), -math.cos(a))
    a, b = v(shank), v(thigh)
    return math.degrees(math.acos((a[0]*b[0]+a[1]*b[1]) / math.hypot(*a) / math.hypot(*b)))
for lean in (0, 20):
    for theta in (170, 150, 135, 110, 90, 70):
        t0 = proj(theta, lean, 0)
        print(f"lean {lean:2d} included {theta:3d} (check {t0:5.1f}) | " + " ".join(f"yaw{phi}:{proj(theta, lean, phi)-t0:+5.1f}" for phi in (10, 20, 30, 45, 60)))
