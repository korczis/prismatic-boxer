// Arm circles (ADR 0012, I043): content/exercises/armCircles.json declares every name used here.
// Generated blocks repeat per plane and per arm because a script defines no functions.
turn = HALF_TURN + HALF_TURN;
if present == 1 && !(tilt > UPRIGHT_TILT) {
  leftOk = !(leftSeen < ARM_VISIBILITY);
  rightOk = !(rightSeen < ARM_VISIBILITY);
  arms = 0;
  if leftOk { arms += 1; }
  if rightOk { arms += 1; }
} else {
  // Nobody upright: no arm's last angle joins up with the next one seen.
  arms = 0;
  sHasLast = false;
  sLHas = false;
  sRHas = false;
  fHasLast = false;
  fLHas = false;
  fRHas = false;
}
if arms > 0 {
  // The sagittal plane: the mean turn of the arms that reach out in it.
  turned = 0;
  rate = 0;
  n = 0;
  if leftOk && !(leftSagRadius < PLANE_REACH) {
    usable = sLHas && t > sLT;
    before = sLTheta;
    beforeT = sLT;
    sLHas = true;
    sLTheta = leftSagTheta;
    sLT = t;
    if usable {
      d = (leftSagTheta - before) % turn;
      if d > HALF_TURN { d -= turn; }
      if d <= 0 - HALF_TURN { d += turn; }
      neighbours = sHasLast && beforeT == sLast;
      size = d;
      if size < 0 { size = 0 - size; }
      if neighbours || !(t - beforeT > BRIDGE_MS || size > BRIDGE_TURN) {
        turned += d;
        rate += d / (t - beforeT) * SECOND;
        n += 1;
      }
    }
  }
  if rightOk && !(rightSagRadius < PLANE_REACH) {
    usable = sRHas && t > sRT;
    before = sRTheta;
    beforeT = sRT;
    sRHas = true;
    sRTheta = rightSagTheta;
    sRT = t;
    if usable {
      d = (rightSagTheta - before) % turn;
      if d > HALF_TURN { d -= turn; }
      if d <= 0 - HALF_TURN { d += turn; }
      neighbours = sHasLast && beforeT == sLast;
      size = d;
      if size < 0 { size = 0 - size; }
      if neighbours || !(t - beforeT > BRIDGE_MS || size > BRIDGE_TURN) {
        turned += d;
        rate += d / (t - beforeT) * SECOND;
        n += 1;
      }
    }
  }
  sLast = t;
  sHasLast = true;
  if n > 0 {
    x = rate / n;
    if sPrimed { sSpeed += CIRCLE_SMOOTHING * (x - sSpeed); } else { sSpeed = x; }
    sPrimed = true;
    size = sSpeed;
    if size < 0 { size = 0 - size; }
    if size < CIRCLE_REST {
      // The arms rest: a circle in progress is forgotten.
      sAcc -= sAcc;
      sPeak = sAcc;
    } else {
      sAcc += turned / n;
      if sPeak == 0 || (sPeak > 0 && sAcc - sPeak > 0) || (sPeak < 0 && sAcc - sPeak < 0) {
        sPeak = sAcc;
      } else {
        // Turning back starts a new circle: what was turned the other way is dropped.
        size = sAcc - sPeak;
        if size < 0 { size = 0 - size; }
        if size > TURN_BACK {
          sAcc -= sPeak;
          sPeak = sAcc;
        }
      }
    }
  }
  // The frontal plane: the mean turn of the arms that reach out in it.
  turned = 0;
  rate = 0;
  n = 0;
  if leftOk && !(leftFroRadius < PLANE_REACH) {
    usable = fLHas && t > fLT;
    before = fLTheta;
    beforeT = fLT;
    fLHas = true;
    fLTheta = leftFroTheta;
    fLT = t;
    if usable {
      d = (leftFroTheta - before) % turn;
      if d > HALF_TURN { d -= turn; }
      if d <= 0 - HALF_TURN { d += turn; }
      neighbours = fHasLast && beforeT == fLast;
      size = d;
      if size < 0 { size = 0 - size; }
      if neighbours || !(t - beforeT > BRIDGE_MS || size > BRIDGE_TURN) {
        turned += d;
        rate += d / (t - beforeT) * SECOND;
        n += 1;
      }
    }
  }
  if rightOk && !(rightFroRadius < PLANE_REACH) {
    usable = fRHas && t > fRT;
    before = fRTheta;
    beforeT = fRT;
    fRHas = true;
    fRTheta = rightFroTheta;
    fRT = t;
    if usable {
      d = (rightFroTheta - before) % turn;
      if d > HALF_TURN { d -= turn; }
      if d <= 0 - HALF_TURN { d += turn; }
      neighbours = fHasLast && beforeT == fLast;
      size = d;
      if size < 0 { size = 0 - size; }
      if neighbours || !(t - beforeT > BRIDGE_MS || size > BRIDGE_TURN) {
        turned += d;
        rate += d / (t - beforeT) * SECOND;
        n += 1;
      }
    }
  }
  fLast = t;
  fHasLast = true;
  if n > 0 {
    x = rate / n;
    if fPrimed { fSpeed += CIRCLE_SMOOTHING * (x - fSpeed); } else { fSpeed = x; }
    fPrimed = true;
    size = fSpeed;
    if size < 0 { size = 0 - size; }
    if size < CIRCLE_REST {
      // The arms rest: a circle in progress is forgotten.
      fAcc -= fAcc;
      fPeak = fAcc;
    } else {
      fAcc += turned / n;
      if fPeak == 0 || (fPeak > 0 && fAcc - fPeak > 0) || (fPeak < 0 && fAcc - fPeak < 0) {
        fPeak = fAcc;
      } else {
        // Turning back starts a new circle: what was turned the other way is dropped.
        size = fAcc - fPeak;
        if size < 0 { size = 0 - size; }
        if size > TURN_BACK {
          fAcc -= fPeak;
          fPeak = fAcc;
        }
      }
    }
  }

  // The plane the arms turn fastest in judges the form of the circle.
  speedNow = 0;
  if sPrimed { speedNow = sSpeed; }
  sizeNow = speedNow;
  if sizeNow < 0 { sizeNow = 0 - sizeNow; }
  frontal = false;
  if fPrimed {
    size = fSpeed;
    if size < 0 { size = 0 - size; }
    if size > sizeNow {
      frontal = true;
      speedNow = fSpeed;
      sizeNow = size;
    }
  }
  if sizeNow >= CIRCLING_SPEED {
    frames += 1;
    radius = 0;
    elbow = 0;
    if leftOk {
      if frontal { radius += leftFroRadius; } else { radius += leftSagRadius; }
      elbow += leftElbow;
    }
    if rightOk {
      if frontal { radius += rightFroRadius; } else { radius += rightSagRadius; }
      elbow += rightElbow;
    }
    radius = radius / arms;
    elbow = elbow / arms;
    if elbow < ARMS_STRAIGHT { bentFrames += 1; }
    if radius < CIRCLE_RADIUS { smallFrames += 1; }
  }

  // A full turn in either plane, the sagittal first, is a circle; the other plane starts over.
  while sAcc >= turn || sAcc <= 0 - turn || fAcc >= turn || fAcc <= 0 - turn {
    if sAcc >= turn || sAcc <= 0 - turn {
      if sAcc > 0 { circle = turn; } else { circle = 0 - turn; }
      sAcc -= circle;
      sPeak = sAcc;
      fAcc -= fAcc;
      fPeak = fAcc;
    } else {
      if fAcc > 0 { circle = turn; } else { circle = 0 - turn; }
      fAcc -= circle;
      fPeak = fAcc;
      sAcc -= sAcc;
      sPeak = sAcc;
    }
    count_rep(circle, t - lastCircle);
    lastCircle = t;
    // Judge form once per circle, from the circling pictures of that circle.
    if frames > 0 && bentFrames / frames > FORM_SHARE {
      name_fault("bentArms");
    } else if frames > 0 && smallFrames / frames > FORM_SHARE {
      name_fault("smallCircles");
    }
    frames = 0;
    bentFrames = 0;
    smallFrames = 0;
  }
}

// The speed of the faster plane, and the direction while the arms circle.
speedNow = 0;
if sPrimed { speedNow = sSpeed; }
sizeNow = speedNow;
if sizeNow < 0 { sizeNow = 0 - sizeNow; }
if fPrimed {
  size = fSpeed;
  if size < 0 { size = 0 - size; }
  if size > sizeNow {
    speedNow = fSpeed;
    sizeNow = size;
  }
}
show("speed", speedNow);
if sizeNow < CIRCLING_SPEED {
  show_phase("still");
} else if speedNow > 0 {
  show_phase("forward");
} else {
  show_phase("backward");
}
