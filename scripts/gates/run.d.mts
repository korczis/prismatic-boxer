import type { Main } from './types';
export function main(
  argv: string[],
  gates?: { flowbite: Main; localOnly: Main; head: Main; nda: Main },
): number;
