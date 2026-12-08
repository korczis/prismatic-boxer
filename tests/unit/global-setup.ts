// @ts-expect-error the scripts are plain JavaScript
import { ensureKernel } from '../../scripts/wasm.mjs';

/** A missing kernel is reported here; the tests that need it then fail and name it. */
export default function setup(): void {
  try {
    ensureKernel();
  } catch (e) {
    console.error(`wasm: ${(e as Error).message}`);
  }
}
