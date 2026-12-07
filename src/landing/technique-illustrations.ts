export type TechniqueIllustrationId = 'pushups' | 'circles' | 'shadowbox';

const shell = (id: TechniqueIllustrationId, title: string, desc: string, art: string): string =>
  `<svg class="w-full" viewBox="0 0 560 280" role="img" aria-labelledby="${id}-title `
  + `${id}-desc" xmlns="http://www.w3.org/2000/svg"><title id="${id}-title">${title}</title>`
  + `<desc id="${id}-desc">${desc}</desc><rect x="1" y="1" width="558" height="278" `
  + 'rx="18" fill="#111827"/><path d="M24 226H536" stroke="#374151" stroke-width="2" '
  + 'stroke-dasharray="5 8"/>' + art + '</svg>';

/** Small, code-native movement diagrams; they stay crisp at every screen size. */
export function techniqueIllustration(id: TechniqueIllustrationId): string {
  if (id === 'pushups') return shell(id, 'Klik: pevná linie těla a kontrolovaný pohyb dolů',
    'Boční pohled na dvě polohy kliku. Tělo zůstává rovné, loket se při klesání ohýbá.',
    '<path d="M128 118 216 148 327 154 422 184" fill="none" stroke="#9ca3af" '
    + 'stroke-width="15" stroke-linecap="round" stroke-linejoin="round" opacity=".38"/>'
    + '<circle cx="110" cy="108" r="18" fill="#d9f63f" opacity=".45"/>'
    + '<path d="M128 108 224 110 327 160 422 186" fill="none" stroke="#d9f63f" '
    + 'stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M224 110 224 194M224 194 255 220M224 194 193 220" fill="none" '
    + 'stroke="#d9f63f" stroke-width="9" stroke-linecap="round"/>'
    + '<path d="M327 160 358 210M327 160 303 202" fill="none" stroke="#9ca3af" '
    + 'stroke-width="9" stroke-linecap="round" opacity=".65"/>'
    + '<path d="M452 98v64m0 0-11-13m11 13 11-13" fill="none" stroke="#d9f63f" '
    + 'stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<text x="470" y="137" fill="#d1d5db" font-size="14" font-family="sans-serif">dolů</text>'
    + '<text x="36" y="255" fill="#9ca3af" font-size="13" font-family="sans-serif">'
    + 'bok · hlava, trup a nohy v jedné linii</text>');

  if (id === 'circles') return shell(id, 'Kroužení pažemi: široký kruh a změna směru',
    'Pohled zepředu na stojící postavu a dvě kruhové šipky kolem paží.',
    '<circle cx="280" cy="70" r="20" fill="#d9f63f"/>'
    + '<path d="M280 94v85m0-60-89-32m89 32 89-32m-89 92-47 46m47-46 47 46" '
    + 'fill="none" stroke="#d9f63f" stroke-width="11" stroke-linecap="round" '
    + 'stroke-linejoin="round"/>'
    + '<path d="M104 116a93 72 0 0 1 152-37m-1 0-19-3m19 3-5 18M456 116a93 72 0 0 '
    + '1-152-37m1 0 19-3m-19 3 5 18" fill="none" stroke="#d9f63f" stroke-width="4" '
    + 'stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 7" '
    + 'class="motion-safe:animate-pulse"/>'
    + '<text x="45" y="180" fill="#d1d5db" font-size="14" font-family="sans-serif">'
    + 'celý rozsah</text><text x="415" y="180" fill="#d1d5db" font-size="14" '
    + 'font-family="sans-serif">vpřed i vzad</text>'
    + '<text x="36" y="255" fill="#9ca3af" font-size="13" font-family="sans-serif">'
    + 'zepředu nebo z boku · paže opisují široký kruh</text>');

  return shell(id, 'Shadowboxing: kryt, přímý úder a návrat ruky',
    'Pohled zepředu na postavu s jednou rukou u brady a druhou rukou v přímém úderu.',
    '<circle cx="280" cy="70" r="21" fill="#d9f63f"/>'
    + '<path d="M280 96v88m0-59-42 12-29-39m71 27 70-18 83-1m-83 1 14 48m-14-48-14 48 '
    + 'm-62 29-34 40m34-40 34 40" fill="none" stroke="#d9f63f" stroke-width="11" '
    + 'stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M343 124h83m0 0-15-11m15 11-15 11" fill="none" stroke="#d9f63f" '
    + 'stroke-width="4" stroke-linecap="round" stroke-linejoin="round" '
    + 'class="motion-safe:animate-pulse"/>'
    + '<path d="M196 105q-24 3-34 22m181 53q31-2 42-23" fill="none" stroke="#9ca3af" '
    + 'stroke-width="3" stroke-dasharray="5 6"/>'
    + '<text x="38" y="150" fill="#d1d5db" font-size="14" font-family="sans-serif">'
    + 'ruka zpět ke krytu</text><text x="430" y="108" fill="#d1d5db" font-size="14" '
    + 'font-family="sans-serif">přímý úder</text>'
    + '<text x="36" y="255" fill="#9ca3af" font-size="13" font-family="sans-serif">'
    + 'zepředu · údery střídej s návratem do krytu</text>');
}
