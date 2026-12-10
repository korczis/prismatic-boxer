import type { Main } from './types';
export function main(
  argv: string[],
  gates?: {
    flowbite: Main; localOnly: Main; head: Main; mobileFirst: Main; claims: Main; i18n: Main;
    nda: Main; semver: Main; sections: Main; existence: Main;
  },
): number;
