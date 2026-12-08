// p5.js assembled from the modules the hero uses, instead of the full build (`import 'p5'`),
// which also bundles the friendly-error system, the DOM helpers and data utilities. The hero
// (src/landing/hero.ts) and the living background (src/ambient/sketch.ts) share it.
import './p5-offline';
import p5 from 'p5/core';
import accessibility from 'p5/accessibility';
import color from 'p5/color';
import events from 'p5/events';
import math from 'p5/math';
import shape from 'p5/shape';

for (const module of [shape, accessibility, color, events, math]) module(p5);

export default p5;
