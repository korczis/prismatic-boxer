// The service worker's entry: src/pwa/plugin.ts bundles this file into dist/sw.js (an IIFE: a
// classic worker script, which every browser that installs web apps runs) and defines the
// manifest of the build it belongs to.
import type { SwManifest } from './precache';
import { serve, type SwScope } from './sw';

declare const __SW_MANIFEST__: SwManifest;

serve(self as unknown as SwScope, __SW_MANIFEST__);
