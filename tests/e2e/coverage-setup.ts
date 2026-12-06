import { CoverageReport } from 'monocart-coverage-reports';
import { coverageOptions } from './fixtures';

/** Drops coverage cached by an earlier, possibly interrupted, run before this one adds to it. */
export default async function setup(): Promise<void> {
  new CoverageReport(coverageOptions).cleanCache();
}
