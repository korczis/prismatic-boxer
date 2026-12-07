import type { BuildInfo } from '../../src/ui/version';
import type { Run } from './lib.mjs';
export function buildInfo(root?: string, env?: Record<string, string | undefined>, run?: Run,
  now?: Date): BuildInfo;
