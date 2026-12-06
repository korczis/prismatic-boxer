// Types of the gate scripts, for the tests that import them (tests/unit/gates.test.ts).
export interface Finding {
  path: string;
  line?: number;
  message: string;
}
export type Run = (argv: string[]) => { status: number | null; stdout: string };
export type Main = (argv: string[]) => number;
