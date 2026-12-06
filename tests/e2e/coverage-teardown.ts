import { CoverageReport } from 'monocart-coverage-reports';
import { coverageOptions } from './fixtures';

/** Generates the merged end-to-end coverage report once, after every worker has finished. */
export default async function teardown(): Promise<void> {
  await new CoverageReport(coverageOptions).generate();
}
