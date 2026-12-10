# Glossary

Every technique, fault, score, grade and rank the app recognises, and the words it trains and measures with, each with what it cannot tell apart.
The body's measurements (speeds, angles, energy) have their own page,
[Biomechanics](biomechanics.md).
The entries are in Czech, as the app shows them; the app's own view is
[`#/slovnik`](https://korczis.github.io/prismatic-boxer/app/#/slovnik).

Names, thresholds and figures come from the tables the analysers run on
([`techniques.ts`](../src/analysis/techniques.ts), [`grading.ts`](../src/analysis/grading.ts),
[`glossary.ts`](../src/analysis/glossary.ts)). Each figure is the synthetic athlete
([`synth.ts`](../src/demo/synth.ts)) doing the drill the tests count: the whole movement in grey,
the path of the fist, the head or the foot in green.

## How to read an entry

Each entry has these parts, in this order; an entry leaves out those it lacks (a term has no
figure or signal):

- **The name**, in Czech as the app shows it, then the English term and, for a punch, its boxing
  number.
- **The figure**: the synthetic athlete in the drill, the whole movement in grey and the path of
  the fist, the head or the foot in green.
- **What it is**, in a sentence.
- **Jak se pozná** (*how it is recognised*): the signal the analyser reads, in the words of its
  constants.
- **Co nerozliší** (*what it cannot tell apart*): the movements the camera confuses with it, and
  why. `(experimentální)` after it marks what the camera reads less reliably, because it rests on depth or
  on your own movement alone ([defence](recognition.md#defence-defencets),
  [stance](recognition.md#stance-stancets)).
- **The evidence line**: every constant it uses with its value and the line that defines it, the
  file that implements it, the section of the docs that explains it (for a technique or a fault,
  the [recognition rules](recognition.md)), and the related entries.

How reliable any of it is: every entry is tested on the synthetic athlete
([recognition rules](recognition.md#how-the-rules-are-tested)); none is yet measured on people
([the replay harness](replay.md), [the reliability audit](audit/README.md)).

## Index

<!-- boxer:derived:begin index -->
| Group | In the app | Entries | Experimental |
| --- | --- | --- | --- |
| Techniques | **Techniky** | [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Hák](#hook) · [Zvedák](#uppercut) · [Hák na tělo](#bodyHook) · [Zvedák na tělo](#bodyUppercut) · [Overhand](#overhand) · [Úklon](#slip) · [Rolování](#roll) · [Podsed](#duck) · [Kryt](#block) · [Odraz](#parry) · [Kombinace 1-2](#1-2) · [Kombinace 1-2-3](#1-2-3) · [Kombinace 1-1-2](#1-1-2) · [Ortodoxní postoj](#orthodox) · [Postoj southpaw](#southpaw) · [Direkt přední rukou na tělo](#bodyJab) · [Direkt zadní rukou na tělo](#bodyCross) · [Kombinace 1-2-3-2](#1-2-3-2) · [Kombinace 1-6-3-2](#1-6-3-2) · [Kombinace 1-2 a otočka](#1-2-pivot) · [Direkt a krok vzad](#1-back) · [Krok vpřed](#stepForward) · [Krok vzad](#stepBack) · [Úkrok vlevo](#stepLeft) · [Úkrok vpravo](#stepRight) · [Přísunový poskok](#shuffle) · [Kyvadlový krok](#pendulum) · [Změna postoje](#switchStance) · [Krok do úhlu](#angleStep) · [Obcházení](#circling) · [Otočka na přední noze](#leadPivot) · [Otočka na zadní noze](#rearPivot) · [Hák s otočkou](#checkHook) | 22 |
| Faults | **Chyby** | [Mělký klik](#shallow) · [Propadlá záda](#hipsSag) · [Zvednutý zadek](#hipsPike) · [Mělký dřep](#shallowSquat) · [Pokrčené paže](#bentArms) · [Malé kruhy](#smallCircles) · [Spadlý kryt](#guardDown) · [Nedopnutý úder](#bentPunch) · [Mělký výpad](#lungeShallow) · [Koleno daleko před kotníkem](#kneeForward) · [Koleno padá dovnitř](#kneeValgus) · [Náklon trupu ve výpadu](#torsoLean) · [Ruce nedošly nad hlavu](#armsLow) · [Nohy zůstaly u sebe](#feetNarrow) · [Propadlé boky v planku](#plankSag) · [Zvednuté boky v planku](#plankPike) | 0 |
| Score and its parts | **Měření** | [Technické skóre](#score) · [Propnutí](#extension) · [Návrat do gardy](#retraction) · [Rotace ramen](#rotation) · [Kryt druhé ruky](#cover) · [Rychlost](#speed) · [Údery za minutu](#ppm) · [Čas v gardě](#guardShare) · [Výdrž v planku](#heldS) | 2 |
| Grades | **Známky** | [Známka 1: výborně](#grade-1) · [Známka 2: chvalitebně](#grade-2) · [Známka 3: dobře](#grade-3) · [Známka 4: dostatečně](#grade-4) · [Známka 5: nedostatečně](#grade-5) | 0 |
| Ranks | **Hodnosti** | [Nováček](#rank-novacek) · [Učeň](#rank-ucen) · [Amatér](#rank-amater) · [Borec](#rank-borec) · [Mistr techniky](#rank-mistr) | 0 |
| Words of training and measuring | **Pojmy** | [Opakování](#rep) · [Kruh](#circle) · [Série](#set) · [Kolo](#round) · [Pauza](#rest) · [Garda](#guard) · [Rozpoznání cviku](#recognition) · [Bod těla](#landmark) · [Viditelnost](#visibility) · [Záběr](#framing) · [Snímková frekvence](#fps) · [Pojistka vstupu](#inputGate) · [Odezva](#latency) · [Filtr One Euro](#oneEuro) · [Progrese](#progression) · [Rozcvička](#warmup) · [Interval](#interval) · [Výdrž](#hold) · [Rozsah pohybu](#range) · [Odlehčený den](#deload) · [Deník](#journal) | 0 |
<!-- boxer:derived:end index -->

<!-- boxer:derived:begin entries -->
## Techniky

### <a id="jab"></a>Direkt přední rukou (jab (1))

![Direkt přední rukou](img/technique-jab.svg)

Rychlý přímý úder přední rukou: otevírá kombinace a drží soupeře na vzdálenost.

**Jak se pozná:** Zápěstí se z gardy vzdálí od ramene na plnou délku paže (dosah nad EXTENDED) v úrovni ramene a začne se vracet; loket se otevře aspoň na STRAIGHT_ELBOW.

**Co nerozliší:** Vidíme ruku, ne zásah: rychlé natažení paže pro něco před tebou vypadá stejně. Čelem ke kameře se úder počítá, ale nehodnotí, když model ztratí hloubku paže.

[`RETRACTED` = 0.6](../src/analysis/shadowbox.ts#L52), [`EXTENDED` = 0.85](../src/analysis/shadowbox.ts#L53), [`REACH_GROWTH` = 0.24](../src/analysis/shadowbox.ts#L84), [`STRAIGHT_ELBOW` = 150](../src/analysis/shadowbox.ts#L60), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score) · [Nedopnutý úder](#bentPunch) · algoglyph: [A hand on the mouse](https://korczis.github.io/algoglyph/#/p/human-pointing)

### <a id="cross"></a>Direkt zadní rukou (cross (2))

![Direkt zadní rukou](img/technique-cross.svg)

Přímý úder zadní rukou s rotací boků a ramen: nejtvrdší přímý úder.

**Jak se pozná:** Jako direkt, zadní rukou; přední a zadní ruku určuje rozpoznaný postoj.

**Co nerozliší:** Od direktu přední rukou ho odlišuje jen postoj. Dokud se postoj nepozná, bere se levá ruka jako přední, takže u leváka se mohou prohodit.

[`RETRACTED` = 0.6](../src/analysis/shadowbox.ts#L52), [`EXTENDED` = 0.85](../src/analysis/shadowbox.ts#L53), [`REACH_GROWTH` = 0.24](../src/analysis/shadowbox.ts#L84), [`STRAIGHT_ELBOW` = 150](../src/analysis/shadowbox.ts#L60), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score) · [Nedopnutý úder](#bentPunch)

### <a id="hook"></a>Hák (hook (3, 4))

![Hák](img/technique-hook.svg)

Úder pokrčenou paží vedený zboku k bradě; přední hák je 3, zadní 4.

**Jak se pozná:** Pokrčená paže (loket mezi 50° a 130°) vede pěst v úrovni ramene směrem ke středu těla aspoň o SWING během PUNCH_WINDOW; paže, která se po úderu skládá domů aspoň o FOLDING své délky, hák není.

**Co nerozliší:** Nerozezná hák od otevřené facky ani od rychlého otření obličeje zboku: pěst a dlaň mají stejné zápěstí.

[`SWING` = 0.25](../src/analysis/shadowbox.ts#L62), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63), [`REFRACTORY` = 300](../src/analysis/shadowbox.ts#L65), [`FOLDING` = 0.15](../src/analysis/shadowbox.ts#L86) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="uppercut"></a>Zvedák (uppercut (5, 6))

![Zvedák](img/technique-uppercut.svg)

Úder pokrčenou paží zdola nahoru na bradu; přední zvedák je 5, zadní 6.

**Jak se pozná:** Pokrčená paže zvedne pěst aspoň o SWING a pěst skončí nad gardou, aspoň UPPERCUT_TOP nad ramenem; zvedání rukou z volného visu se nepočítá, ani když druhá pěst stoupá s ní aspoň o BOTH_RISE (kryt, kruhy).

**Co nerozliší:** Nerozezná úder od rychlého zvednutí pokrčené ruky nad hlavu, třeba k upravení vlasů.

[`SWING` = 0.25](../src/analysis/shadowbox.ts#L62), [`UPPERCUT_TOP` = 0.16](../src/analysis/shadowbox.ts#L71), [`BOTH_RISE` = 0.15](../src/analysis/shadowbox.ts#L74), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="bodyHook"></a>Hák na tělo (body hook (3, 4))

![Hák na tělo](img/technique-bodyHook.svg)

Hák vedený níž, na žebra nebo játra; přední i zadní rukou, v kombinaci jako 3 a 4.

**Jak se pozná:** Jako hák, ale pěst se pohybuje ve výšce trupu: BODY_TOP až BODY_LOW pod ramenem.

**Co nerozliší:** Rychlé založení rukou přes břicho vede zápěstí stejnou cestou.

[`SWING` = 0.25](../src/analysis/shadowbox.ts#L62), [`BODY_TOP` = 0.15](../src/analysis/shadowbox.ts#L76), [`BODY_LOW` = 0.45](../src/analysis/shadowbox.ts#L77) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="bodyUppercut"></a>Zvedák na tělo (body uppercut (5, 6))

![Zvedák na tělo](img/technique-bodyUppercut.svg)

Zvedák vedený zdola dopředu do žaludku nebo solaru; v kombinaci jako 5 a 6.

**Jak se pozná:** Pokrčená paže zvedne pěst aspoň o BODY_RISE a zároveň ji pošle dopředu aspoň o BODY_DRIVE; pěst zůstane ve výšce trupu.

**Co nerozliší (experimentální):** Pohyb dopředu se čte z hloubky, kterou model pózy odhaduje nejhůř; přeložení rukou přes břicho může vypadat podobně.

[`BODY_RISE` = 0.15](../src/analysis/shadowbox.ts#L79), [`BODY_DRIVE` = 0.2](../src/analysis/shadowbox.ts#L80), [`BODY_TOP` = 0.15](../src/analysis/shadowbox.ts#L76), [`BODY_LOW` = 0.45](../src/analysis/shadowbox.ts#L77) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="overhand"></a>Overhand (overhand)

![Overhand](img/technique-overhand.svg)

Zadní ruka vedená obloukem přes vrchol dolů na hlavu, často přes soupeřův direkt.

**Jak se pozná:** Plně natažená paže jako u direktu, ale pěst předtím vystoupala aspoň OVERHAND_RISE nad rameno a na cíl padá shora.

**Co nerozliší:** Nerozezná přední a zadní ruku jinak než postojem; hod míčkem vrchem vypadá stejně.

[`OVERHAND_RISE` = 0.22](../src/analysis/shadowbox.ts#L82), [`EXTENDED` = 0.85](../src/analysis/shadowbox.ts#L53) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="slip"></a>Úklon (slip)

![Úklon](img/technique-slip.svg)

Krátký úhyb hlavou do strany mimo linii přímého úderu a zpět, ruce zůstávají v gardě.

**Jak se pozná:** Nos se v obraze posune do strany aspoň o SLIP_SHIFT šířky ramen, hlava neklesne o ROLL_DIP a do DEFENCE_WINDOW se vrátí; ruce jsou přitom v gardě.

**Co nerozliší (experimentální):** Čte se jen hlava v obraze: v bočním postoji se ramena zúží a posun vychází větší, a nahnutí, abys na něco viděl, vypadá stejně.

[`SLIP_SHIFT` = 0.3](../src/analysis/defence.ts#L9), [`ROLL_DIP` = 0.5](../src/analysis/defence.ts#L11), [`DEFENCE_WINDOW` = 1200](../src/analysis/defence.ts#L15), [`DEFENCE_GUARD` = 0.5](../src/analysis/defence.ts#L17) · [`src/analysis/defence.ts`](../src/analysis/defence.ts) · [defence-defencets](recognition.md#defence-defencets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown)

### <a id="roll"></a>Rolování (roll, bob and weave)

![Rolování](img/technique-roll.svg)

Podsednutí pod hák obloukem ve tvaru U: dolů, do strany a nahoru na druhé straně.

**Jak se pozná:** Nos v obraze klesne aspoň o ROLL_DIP výšky krku, cestou se posune do strany aspoň o ROLL_SHIFT šířky ramen a do DEFENCE_WINDOW se zvedne zpět.

**Co nerozliší (experimentální):** Pokles se čte z obrazu, protože světové souřadnice jsou vztažené k bokům, které klesají s hlavou; kamera, která se hýbe, vypadá stejně.

[`ROLL_DIP` = 0.5](../src/analysis/defence.ts#L11), [`ROLL_SHIFT` = 0.4](../src/analysis/defence.ts#L13), [`DEFENCE_WINDOW` = 1200](../src/analysis/defence.ts#L15), [`DEFENCE_GUARD` = 0.5](../src/analysis/defence.ts#L17) · [`src/analysis/defence.ts`](../src/analysis/defence.ts) · [defence-defencets](recognition.md#defence-defencets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown)

### <a id="duck"></a>Podsed (duck)

![Podsed](img/technique-duck.svg)

Pokrčení v kolenou rovně dolů pod úder a zpět, ruce zůstávají u brady.

**Jak se pozná:** Jako rolování, ale hlava se cestou neposune do strany o ROLL_SHIFT.

**Co nerozliší (experimentální):** Dřep s rukama u brady a kamera, která se pohne nahoru a zpět, vypadají stejně.

[`ROLL_DIP` = 0.5](../src/analysis/defence.ts#L11), [`ROLL_SHIFT` = 0.4](../src/analysis/defence.ts#L13), [`DEFENCE_WINDOW` = 1200](../src/analysis/defence.ts#L15), [`DEFENCE_GUARD` = 0.5](../src/analysis/defence.ts#L17) · [`src/analysis/defence.ts`](../src/analysis/defence.ts) · [defence-defencets](recognition.md#defence-defencets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown)

### <a id="block"></a>Kryt (block, high guard)

![Kryt](img/technique-block.svg)

Předloktí zvednutá před čelo, která zachytí úder na hlavu.

**Jak se pozná:** Zápěstí nad úrovní nosu (aspoň BLOCK_RISE), blíž než BLOCK_REACH od nosu, loket pokrčený pod BLOCK_ELBOW, drženo aspoň BLOCK_HOLD.

**Co nerozliší (experimentální):** Bez soupeře nevidíme úder, který kryt chytá: ruce na hlavě vypadají stejně.

[`BLOCK_RISE` = 0.05](../src/analysis/defence.ts#L26), [`BLOCK_REACH` = 0.3](../src/analysis/defence.ts#L27), [`BLOCK_ELBOW` = 110](../src/analysis/defence.ts#L28), [`BLOCK_HOLD` = 250](../src/analysis/defence.ts#L29) · [`src/analysis/defence.ts`](../src/analysis/defence.ts) · [defence-defencets](recognition.md#defence-defencets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown)

### <a id="parry"></a>Odraz (parry)

![Odraz](img/technique-parry.svg)

Krátké plácnutí dlaní, které odkloní přímý úder stranou.

**Jak se pozná:** Pěst z gardy přejede před obličejem přes střed těla aspoň o PARRY_CROSS, celkem aspoň o PARRY_SWEEP během PARRY_WINDOW, s pokrčenou paží.

**Co nerozliší (experimentální):** Je to malý pohyb ruky a bez soupeřova úderu vypadá stejně jako setření potu z obličeje.

[`PARRY_CROSS` = 0.05](../src/analysis/defence.ts#L32), [`PARRY_SWEEP` = 0.15](../src/analysis/defence.ts#L33), [`PARRY_WINDOW` = 300](../src/analysis/defence.ts#L34) · [`src/analysis/defence.ts`](../src/analysis/defence.ts) · [defence-defencets](recognition.md#defence-defencets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown)

### <a id="1-2"></a>Kombinace 1-2 (one-two)

![Kombinace 1-2](img/technique-1-2.svg)

Direkt a hned za ním direkt zadní rukou: základní kombinace boxu.

**Jak se pozná:** Údery, mezi nimiž neuplyne víc než COMBO_GAP, tvoří řadu; řada se pojmenuje nejdelší známou kombinací, kterou začíná.

**Co nerozliší:** Pozná pořadí a tempo, ne záměr: dva samostatné údery rychle po sobě jsou také 1-2. Vynechaný úder kombinaci změní.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross)

### <a id="1-2-3"></a>Kombinace 1-2-3 (one-two-hook)

![Kombinace 1-2-3](img/technique-1-2-3.svg)

Direkt, direkt zadní rukou a přední hák.

**Jak se pozná:** Řada úderů s mezerami do COMBO_GAP, která začíná 1, 2, 3.

**Co nerozliší:** Stejně jako u 1-2; delší řada se pojmenuje nejdelší známou kombinací, kterou začíná, takže 1-2-3-2 je 1-2-3-2 a 1-2-3-6 je 1-2-3.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Hák](#hook)

### <a id="1-1-2"></a>Kombinace 1-1-2 (double jab, cross)

![Kombinace 1-1-2](img/technique-1-1-2.svg)

Dva direkty a direkt zadní rukou: první direkt měří, druhý otevírá kryt.

**Jak se pozná:** Řada úderů s mezerami do COMBO_GAP, která začíná 1, 1, 2.

**Co nerozliší:** Stejně jako u 1-2; druhý direkt se počítá, jen když se ruka mezi údery vrátí.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross)

### <a id="orthodox"></a>Ortodoxní postoj (orthodox stance)

![Ortodoxní postoj](img/technique-orthodox.svg)

Levá noha a levá ruka vpředu, pravá ruka u brady: postoj praváků.

**Jak se pozná:** V gardě je levé rameno a levá ruka blíž kameře než pravé, součet rozdílů hloubky přesáhne STANCE_MARGIN (vyhlazeno přes STANCE_SMOOTH).

**Co nerozliší (experimentální):** Postoj se čte z hloubky ramen a rukou, nejslabší osy modelu; dokud se nepozná, čte se přední ruka jako u ortodoxního postoje.

[`STANCE_MARGIN` = 0.08](../src/analysis/stance.ts#L9), [`STANCE_SMOOTH` = 0.05](../src/analysis/stance.ts#L11) · [`src/analysis/stance.ts`](../src/analysis/stance.ts) · [stance-stancets](recognition.md#stance-stancets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Hák](#hook) · [Zvedák](#uppercut) · [Hák na tělo](#bodyHook) · [Zvedák na tělo](#bodyUppercut) · [Direkt přední rukou na tělo](#bodyJab) · [Direkt zadní rukou na tělo](#bodyCross)

### <a id="southpaw"></a>Postoj southpaw (southpaw stance)

![Postoj southpaw](img/technique-southpaw.svg)

Pravá noha a pravá ruka vpředu: zrcadlový postoj, typicky leváků.

**Jak se pozná:** Jako ortodoxní postoj, jen blíž kameře je pravá strana.

**Co nerozliší (experimentální):** Stejně jako u ortodoxního postoje: čte se z hloubky.

[`STANCE_MARGIN` = 0.08](../src/analysis/stance.ts#L9), [`STANCE_SMOOTH` = 0.05](../src/analysis/stance.ts#L11) · [`src/analysis/stance.ts`](../src/analysis/stance.ts) · [stance-stancets](recognition.md#stance-stancets) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Hák](#hook) · [Zvedák](#uppercut) · [Hák na tělo](#bodyHook) · [Zvedák na tělo](#bodyUppercut) · [Direkt přední rukou na tělo](#bodyJab) · [Direkt zadní rukou na tělo](#bodyCross)

### <a id="bodyJab"></a>Direkt přední rukou na tělo (jab to the body (1))

![Direkt přední rukou na tělo](img/technique-bodyJab.svg)

Direkt přední rukou na solar nebo žaludek: pokrčíš kolena, aby rameno bylo v úrovni cíle, a paži propneš celou. Často otevírá kombinaci s přechodem z těla na hlavu.

**Jak se pozná:** Jako direkt, ale pěst na plném dosahu skončí BODY_STRAIGHT_DROP až STRAIGHT_LEVEL pod ramenem: paže míří šikmo dolů na trup.

**Co nerozliší (experimentální):** Hlavu od těla dělí jen výška pěsti vůči rameni; když se předkloníš v pase místo pokrčení kolen, nebo kamera stojí nízko či vysoko, může se direkt na tělo číst jako na hlavu a obráceně.

[`RETRACTED` = 0.6](../src/analysis/shadowbox.ts#L52), [`EXTENDED` = 0.85](../src/analysis/shadowbox.ts#L53), [`BODY_STRAIGHT_DROP` = 0.15](../src/analysis/shadowbox.ts#L58), [`STRAIGHT_LEVEL` = 0.25](../src/analysis/shadowbox.ts#L56), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score) · [Nedopnutý úder](#bentPunch)

### <a id="bodyCross"></a>Direkt zadní rukou na tělo (cross to the body (2))

![Direkt zadní rukou na tělo](img/technique-bodyCross.svg)

Direkt zadní rukou na tělo s rotací boků a pokrčenými koleny; v kombinaci se počítá jako 2.

**Jak se pozná:** Jako direkt na tělo, zadní rukou; přední a zadní ruku určuje rozpoznaný postoj.

**Co nerozliší (experimentální):** Stejně jako u direktu přední rukou na tělo; navíc se prohodí s direktem přední rukou, dokud se nepozná postoj.

[`RETRACTED` = 0.6](../src/analysis/shadowbox.ts#L52), [`EXTENDED` = 0.85](../src/analysis/shadowbox.ts#L53), [`BODY_STRAIGHT_DROP` = 0.15](../src/analysis/shadowbox.ts#L58), [`STRAIGHT_LEVEL` = 0.25](../src/analysis/shadowbox.ts#L56), [`PUNCH_WINDOW` = 350](../src/analysis/shadowbox.ts#L63) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score) · [Nedopnutý úder](#bentPunch)

### <a id="1-2-3-2"></a>Kombinace 1-2-3-2 (one-two-hook-cross)

![Kombinace 1-2-3-2](img/technique-1-2-3-2.svg)

Direkt, direkt zadní rukou, přední hák a znovu direkt zadní rukou: hák otočí boky zpátky a nabije další direkt.

**Jak se pozná:** Řada úderů s mezerami do COMBO_GAP, která začíná 1, 2, 3, 2.

**Co nerozliší:** Stejně jako u 1-2; když se druhý direkt zadní rukou nepočítá (ruka se nevrátila do gardy), zbude 1-2-3.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Hák](#hook)

### <a id="1-6-3-2"></a>Kombinace 1-6-3-2 (jab, rear uppercut, lead hook, cross)

![Kombinace 1-6-3-2](img/technique-1-6-3-2.svg)

Direkt, zadní zvedák, přední hák a direkt zadní rukou: zvedák zespodu zvedne soupeřovu gardu a otevře hák.

**Jak se pozná:** Řada úderů s mezerami do COMBO_GAP, která začíná 1, 6, 3, 2.

**Co nerozliší:** Stejně jako u 1-2; zvedák, který neskončí nad gardou, se nepočítá a řada se nepojmenuje.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90), [`UPPERCUT_TOP` = 0.16](../src/analysis/shadowbox.ts#L71) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Zvedák](#uppercut) · [Hák](#hook) · [Direkt zadní rukou](#cross)

### <a id="1-2-pivot"></a>Kombinace 1-2 a otočka (one-two, pivot out)

![Kombinace 1-2 a otočka](img/technique-1-2-pivot.svg)

Direkt a direkt zadní rukou, pak otočka na přední noze mimo soupeřovu linii.

**Jak se pozná:** Řada 1, 2, po které do COMBO_GAP začne otočka na přední noze (leadPivot).

**Co nerozliší (experimentální):** Otočka se čte z hloubky boků a ramen; bez kamery, která vidí chodidla, se kombinace nepozná a zůstane 1-2.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90), [`PIVOT_TURN` = 30](../src/analysis/footwork.ts#L32), [`PLANT_STILL` = 0.08](../src/analysis/footwork.ts#L23) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Direkt zadní rukou](#cross) · [Otočka na přední noze](#leadPivot)

### <a id="1-back"></a>Direkt a krok vzad (jab, step back)

![Direkt a krok vzad](img/technique-1-back.svg)

Direkt a hned krok vzad z dosahu: zadní noha jde první, přední ji následuje.

**Jak se pozná:** Direkt, po kterém do COMBO_GAP začne krok vzad (stepBack).

**Co nerozliší (experimentální):** Krok vzad se čte ze zmenšení postavy v obraze; bez chodidel v záběru zůstane jen direkt.

[`COMBO_GAP` = 800](../src/analysis/shadowbox.ts#L90), [`STEP_SCALE` = 0.05](../src/analysis/footwork.ts#L28) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [boxing-techniques-techniquests](recognition.md#boxing-techniques-techniquests) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt přední rukou](#jab) · [Krok vzad](#stepBack)

### <a id="stepForward"></a>Krok vpřed (step forward, push step)

![Krok vpřed](img/technique-stepForward.svg)

Odraz ze zadní nohy, přední noha jde vpřed a zadní ji hned následuje o stejný kus: šířka i délka postoje zůstanou.

**Jak se pozná:** Obě chodidla se pohnou aspoň o FOOT_MOVE délky trupu, postava v obraze se zvětší aspoň o STEP_SCALE a chodidla klesnou v obraze níž; přední noha vyrazí dřív.

**Co nerozliší (experimentální):** Ke kameře se čte ze zvětšení postavy, ne z hloubky: předklon trupu ji také změní, proto se musí pohnout obě chodidla. Kamera musí vidět chodidla.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SCALE` = 0.05](../src/analysis/footwork.ts#L28) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="stepBack"></a>Krok vzad (step back, push away)

![Krok vzad](img/technique-stepBack.svg)

Odraz z přední nohy, zadní noha jde vzad první a přední ji následuje; chodidla se nesmí k sobě přiblížit.

**Jak se pozná:** Jako krok vpřed, ale postava se zmenší aspoň o STEP_SCALE a chodidla se v obraze zvednou.

**Co nerozliší (experimentální):** Stejně jako u kroku vpřed: záklon trupu zmenší postavu také, proto se musí pohnout obě chodidla.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SCALE` = 0.05](../src/analysis/footwork.ts#L28) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Direkt a krok vzad](#1-back)

### <a id="stepLeft"></a>Úkrok vlevo (side step left)

![Úkrok vlevo](img/technique-stepLeft.svg)

Odraz z pravé nohy, levá noha jde vlevo první a pravá ji následuje: nohy se nepřekříží ani nesejdou.

**Jak se pozná:** Střed chodidel se v obraze posune doleva (z tvého pohledu) aspoň o STEP_SHIFT délky trupu; noha bližší směru pohybu vyrazí první.

**Co nerozliší:** Posun se měří v délkách trupu, takže nezávisí na vzdálenosti od kamery; kamera, která se otočí, ale vypadá stejně.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SHIFT` = 0.25](../src/analysis/footwork.ts#L25) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="stepRight"></a>Úkrok vpravo (side step right)

![Úkrok vpravo](img/technique-stepRight.svg)

Odraz z levé nohy, pravá noha jde vpravo první a levá ji následuje.

**Jak se pozná:** Jako úkrok vlevo, opačným směrem.

**Co nerozliší:** Stejně jako u úkroku vlevo: měří se v délkách trupu, a otočení kamery vypadá stejně jako krok.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SHIFT` = 0.25](../src/analysis/footwork.ts#L25) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="shuffle"></a>Přísunový poskok (shuffle)

![Přísunový poskok](img/technique-shuffle.svg)

Krátký rychlý posun oběma chodidly naráz, po špičkách, se stejnou šířkou postoje.

**Jak se pozná:** Obě chodidla vyrazí nejvýš SHUFFLE_LAG po sobě a tělo se přesune (jako krok).

**Co nerozliší (experimentální):** Rozdíl mezi poskokem a krokem je pár snímků: při nízké snímkové frekvenci se krok může číst jako poskok a obráceně.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`SHUFFLE_LAG` = 100](../src/analysis/footwork.ts#L30) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="pendulum"></a>Kyvadlový krok (pendulum step)

![Kyvadlový krok](img/technique-pendulum.svg)

Poskok oběma chodidly vpřed a hned zpět: měří vzdálenost a láká soupeře do úderu.

**Jak se pozná:** Obě chodidla vyrazí nejvýš SHUFFLE_LAG po sobě, pohnou se aspoň o FOOT_MOVE a vrátí se: tělo se nakonec nepřesune o STEP_SHIFT ani STEP_SCALE.

**Co nerozliší (experimentální):** Je to pohyb ke kameře a zpět, čtený ze změny velikosti postavy; poskoky na místě s malým pohybem vypadají stejně.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`SHUFFLE_LAG` = 100](../src/analysis/footwork.ts#L30), [`STEP_SHIFT` = 0.25](../src/analysis/footwork.ts#L25), [`STEP_SCALE` = 0.05](../src/analysis/footwork.ts#L28) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="switchStance"></a>Změna postoje (switch stance)

![Změna postoje](img/technique-switchStance.svg)

Přední a zadní noha si vymění místo a s nimi ruce: z ortodoxního postoje do southpaw a zpět.

**Jak se pozná:** Obě chodidla se pohnou, tělo se nepřesune, a linie ramen se přetočí na druhou stranu aspoň o SWITCH_YAW (stance.ts); rozpoznaný postoj se pak změní také.

**Co nerozliší (experimentální):** Otočení ramen se čte z hloubky, nejslabší osy modelu; čelem ke kameře, se čtvercovým postojem, se změna nepozná.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`SWITCH_YAW` = 8](../src/analysis/footwork.ts#L37), [`STANCE_MARGIN` = 0.08](../src/analysis/stance.ts#L9) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Ortodoxní postoj](#orthodox) · [Postoj southpaw](#southpaw)

### <a id="angleStep"></a>Krok do úhlu (angle step)

![Krok do úhlu](img/technique-angleStep.svg)

Krok šikmo vpřed do strany: dostaneš se mimo soupeřovu linii a on tě musí hledat.

**Jak se pozná:** Krok, který se zároveň posune do strany aspoň o STEP_SHIFT a ke kameře nebo od ní aspoň o STEP_SCALE.

**Co nerozliší (experimentální):** Složka ke kameře se čte ze změny velikosti postavy; když je malá, krok se počítá jako úkrok.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SHIFT` = 0.25](../src/analysis/footwork.ts#L25), [`STEP_SCALE` = 0.05](../src/analysis/footwork.ts#L28) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="circling"></a>Obcházení (circling)

![Obcházení](img/technique-circling.svg)

Úkrok do strany s natočením těla, kterým obcházíš soupeře po kruhu a držíš ho před sebou.

**Jak se pozná:** Úkrok aspoň o STEP_SHIFT, během kterého se boky natočí aspoň o CIRCLE_TURN.

**Co nerozliší (experimentální):** Natočení boků se čte z hloubky; bez něj se obcházení počítá jako úkrok.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`STEP_SHIFT` = 0.25](../src/analysis/footwork.ts#L25), [`CIRCLE_TURN` = 12](../src/analysis/footwork.ts#L34) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="leadPivot"></a>Otočka na přední noze (lead-foot pivot)

![Otočka na přední noze](img/technique-leadPivot.svg)

Přední noha zůstane na místě (na bříšku chodidla), zadní noha opíše oblouk a tělo se otočí mimo soupeřovu linii.

**Jak se pozná:** Přední chodidlo se pohne méně než PLANT_STILL délky trupu, zadní aspoň o FOOT_MOVE, a boky i ramena se otočí aspoň o PIVOT_TURN.

**Co nerozliší (experimentální):** Otočení se čte z hloubky boků a ramen, nejslabší osy modelu; přední a zadní nohu určuje postoj, takže dokud se nepozná, bere se levá noha jako přední.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`PLANT_STILL` = 0.08](../src/analysis/footwork.ts#L23), [`PIVOT_TURN` = 30](../src/analysis/footwork.ts#L32) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Kombinace 1-2 a otočka](#1-2-pivot)

### <a id="rearPivot"></a>Otočka na zadní noze (rear-foot pivot)

![Otočka na zadní noze](img/technique-rearPivot.svg)

Zadní noha zůstane na místě a přední opíše oblouk: tělo se otočí a změní úhel.

**Jak se pozná:** Jako otočka na přední noze, na místě ale zůstane zadní chodidlo.

**Co nerozliší (experimentální):** Stejně jako u otočky na přední noze: otočení se čte z hloubky boků a ramen a přední nohu určuje postoj.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`PLANT_STILL` = 0.08](../src/analysis/footwork.ts#L23), [`PIVOT_TURN` = 30](../src/analysis/footwork.ts#L32) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts)

### <a id="checkHook"></a>Hák s otočkou (check hook)

![Hák s otočkou](img/technique-checkHook.svg)

Přední hák a hned otočka na přední noze: soupeř, který se na tebe řítí, proletí kolem a ty stojíš z boku.

**Jak se pozná:** Otočka na přední noze, která začne nejvýš CHECK_HOOK_GAP po předním háku.

**Co nerozliší (experimentální):** Stejně jako u otočky na přední noze; hák, který se nepočítá, z ní udělá obyčejnou otočku.

[`FOOT_MOVE` = 0.1](../src/analysis/footwork.ts#L15), [`FOOT_STILL` = 0.05](../src/analysis/footwork.ts#L17), [`FOOT_SETTLE` = 300](../src/analysis/footwork.ts#L18), [`FOOTWORK_WINDOW` = 2000](../src/analysis/footwork.ts#L20), [`PLANT_STILL` = 0.08](../src/analysis/footwork.ts#L23), [`PIVOT_TURN` = 30](../src/analysis/footwork.ts#L32), [`CHECK_HOOK_GAP` = 600](../src/analysis/footwork.ts#L39) · [`src/analysis/footwork.ts`](../src/analysis/footwork.ts) · [footwork-and-pivots-footworkts](recognition.md#footwork-and-pivots-footworkts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Hák](#hook) · [Otočka na přední noze](#leadPivot)

## Chyby

### <a id="shallow"></a>Mělký klik

Loket se v dolní fázi kliku neohnul dost.

[`PUSHUP_SHALLOW` = 130](../content/thresholds/PUSHUP_SHALLOW.json#L4), [`PUSHUP_DOWN` = 100](../content/thresholds/PUSHUP_DOWN.json#L4) · [`src/analysis/pushups.ts`](../src/analysis/pushups.ts) · [push-ups-pushupsts](recognition.md#push-ups-pushupsts)

### <a id="hipsSag"></a>Propadlá záda

Boky klesly pod linii ramena–kotníky.

[`PUSHUP_LINE` = 165](../content/thresholds/PUSHUP_LINE.json#L4), [`LINE_VISIBILITY` = 0.5](../content/thresholds/LINE_VISIBILITY.json#L4) · [`src/analysis/pushups.ts`](../src/analysis/pushups.ts) · [push-ups-pushupsts](recognition.md#push-ups-pushupsts)

### <a id="hipsPike"></a>Zvednutý zadek

Boky jsou nad linií ramena–kotníky.

[`PUSHUP_LINE` = 165](../content/thresholds/PUSHUP_LINE.json#L4), [`LINE_VISIBILITY` = 0.5](../content/thresholds/LINE_VISIBILITY.json#L4) · [`src/analysis/pushups.ts`](../src/analysis/pushups.ts) · [push-ups-pushupsts](recognition.md#push-ups-pushupsts)

### <a id="shallowSquat"></a>Mělký dřep

Kolena se v dolní fázi dřepu neohnula, až by stehna byla zhruba vodorovně.

[`SQUAT_SHALLOW` = 135](../content/thresholds/SQUAT_SHALLOW.json#L4), [`SQUAT_DOWN` = 100](../content/thresholds/SQUAT_DOWN.json#L4) · [`src/analysis/squats.ts`](../src/analysis/squats.ts) · [squats-squatsts](recognition.md#squats-squatsts)

### <a id="bentArms"></a>Pokrčené paže

Při točení rukama se lokty ohýbají.

[`ARMS_STRAIGHT` = 145](../content/thresholds/ARMS_STRAIGHT.json#L4) · [`src/analysis/armCircles.ts`](../src/analysis/armCircles.ts) · [arm-circles-armcirclests](recognition.md#arm-circles-armcirclests)

### <a id="smallCircles"></a>Malé kruhy

Zápěstí opisuje menší kruh, než paže dovolí.

[`CIRCLE_RADIUS` = 0.6](../content/thresholds/CIRCLE_RADIUS.json#L4) · [`src/analysis/armCircles.ts`](../src/analysis/armCircles.ts) · [arm-circles-armcirclests](recognition.md#arm-circles-armcirclests)

### <a id="guardDown"></a>Spadlý kryt

Mezi údery nejsou obě ruce u brady déle, než je tolerance.

[`GUARD_GRACE` = 1500](../src/analysis/shadowbox.ts#L67), [`GUARD_REACH` = 0.45](../src/analysis/shadowbox.ts#L69) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="bentPunch"></a>Nedopnutý úder

Přímý úder na plném dosahu s lokty pod hranicí propnutí.

[`STRAIGHT_ELBOW` = 150](../src/analysis/shadowbox.ts#L60) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="lungeShallow"></a>Mělký výpad

Přední koleno se ve výpadu neohnulo až k pravému úhlu, nebo zadní koleno nesjelo k zemi.

[`LUNGE_SHALLOW` = 135](../content/thresholds/LUNGE_SHALLOW.json#L4), [`LUNGE_DOWN` = 105](../content/thresholds/LUNGE_DOWN.json#L4), [`LUNGE_KNEE_DROP` = 0.5](../content/thresholds/LUNGE_KNEE_DROP.json#L4) · [`src/analysis/lunges.ts`](../src/analysis/lunges.ts) · [lunges-lungests](recognition.md#lunges-lungests)

### <a id="kneeForward"></a>Koleno daleko před kotníkem

Ve spodní pozici výpadu je přední koleno daleko před kotníkem: krok byl krátký a váha jde na koleno.

[`LUNGE_KNEE_AHEAD` = 0.3](../content/thresholds/LUNGE_KNEE_AHEAD.json#L4) · [`src/analysis/lunges.ts`](../src/analysis/lunges.ts) · [lunges-lungests](recognition.md#lunges-lungests)

### <a id="kneeValgus"></a>Koleno padá dovnitř

Přední koleno uhýbá ve spodní pozici dovnitř od spojnice kyčle a kotníku (valgozita). Posuzuje se jen čelem ke kameře.

[`LUNGE_VALGUS` = 0.15](../content/thresholds/LUNGE_VALGUS.json#L4) · [`src/analysis/lunges.ts`](../src/analysis/lunges.ts) · [lunges-lungests](recognition.md#lunges-lungests)

### <a id="torsoLean"></a>Náklon trupu ve výpadu

Trup se ve spodní pozici výpadu odklání od svislice, kterýmkoli směrem, víc, než je tolerance.

[`LUNGE_LEAN` = 25](../content/thresholds/LUNGE_LEAN.json#L4) · [`src/analysis/lunges.ts`](../src/analysis/lunges.ts) · [lunges-lungests](recognition.md#lunges-lungests)

### <a id="armsLow"></a>Ruce nedošly nad hlavu

Panák, při kterém se ruce zvedly, ale nedostaly se nad hlavu: nepočítá se.

[`JACK_ARMS_UP` = 140](../content/thresholds/JACK_ARMS_UP.json#L4), [`JACK_ARMS_HALF` = 90](../content/thresholds/JACK_ARMS_HALF.json#L4) · [`src/analysis/jumpingJacks.ts`](../src/analysis/jumpingJacks.ts) · [jumping-jacks-jumpingjacksts](recognition.md#jumping-jacks-jumpingjacksts)

### <a id="feetNarrow"></a>Nohy zůstaly u sebe

Panák, při kterém se chodidla nerozjela do stran dost daleko: nepočítá se.

[`JACK_FEET_OPEN` = 2](../content/thresholds/JACK_FEET_OPEN.json#L4), [`JACK_FEET_CLOSED` = 1.5](../content/thresholds/JACK_FEET_CLOSED.json#L4) · [`src/analysis/jumpingJacks.ts`](../src/analysis/jumpingJacks.ts) · [jumping-jacks-jumpingjacksts](recognition.md#jumping-jacks-jumpingjacksts)

### <a id="plankSag"></a>Propadlé boky v planku

Boky klesly pod linii ramena–kotníky na déle, než je tolerance; výdrž se mezitím nepočítá.

[`PLANK_LINE` = 160](../content/thresholds/PLANK_LINE.json#L4), [`PLANK_GRACE` = 600](../content/thresholds/PLANK_GRACE.json#L4) · [`src/analysis/plank.ts`](../src/analysis/plank.ts) · [plank-plankts](recognition.md#plank-plankts) · [Výdrž v planku](#heldS)

### <a id="plankPike"></a>Zvednuté boky v planku

Boky jsou nad linií ramena–kotníky déle, než je tolerance; výdrž se mezitím nepočítá.

[`PLANK_LINE` = 160](../content/thresholds/PLANK_LINE.json#L4), [`PLANK_GRACE` = 600](../content/thresholds/PLANK_GRACE.json#L4) · [`src/analysis/plank.ts`](../src/analysis/plank.ts) · [plank-plankts](recognition.md#plank-plankts) · [Výdrž v planku](#heldS)

## Měření

### <a id="score"></a>Technické skóre (technique score)

Body 0 až 100 za každý úder, vážený součet pěti částí. Úder se hodnotí, až se pěst vrátí do gardy.

**Jak se pozná:** Propnutí 25 %, Návrat do gardy 20 %, Rotace ramen 20 %, Kryt druhé ruky 20 %, Rychlost 15 %

**Co nerozliší:** Měří formu, jak ji vidí kamera, ne sílu ani zásah. Při nízké snímkové frekvenci, pomalé odezvě nebo úderu přímo do kamery se úder počítá, ale nehodnotí.

[`SCORE_MIN_FPS` = 24](../src/analysis/quality.ts#L8), [`SCORE_MAX_LATENCY` = 100](../src/analysis/quality.ts#L10), [`FORESHORTENED` = 0.7](../src/analysis/shadowbox.ts#L96) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Propnutí](#extension) · [Návrat do gardy](#retraction) · [Rotace ramen](#rotation) · [Kryt druhé ruky](#cover) · [Rychlost](#speed) · [Známka 1: výborně](#grade-1) · algoglyph: [Grading a movement with dynamic time warping](https://korczis.github.io/algoglyph/#/p/dynamic-time-warping)

### <a id="extension"></a>Propnutí

Přímé údery a overhand: jak se loket otevře na plném dosahu. Háky a zvedáky: jak blízko je úhel lokte rozmezí, ve kterém úder nese váhu.

**Jak se pozná:** Váha 25 % technického skóre.

[`EXTENSION_MIN` = 120](../src/analysis/grading.ts#L10), [`EXTENSION_FULL` = 165](../src/analysis/grading.ts#L11), [`BENT_BEST_MIN` = 70](../src/analysis/grading.ts#L13), [`BENT_BEST_MAX` = 115](../src/analysis/grading.ts#L14), [`BENT_TOLERANCE` = 40](../src/analysis/grading.ts#L16) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="retraction"></a>Návrat do gardy

Za jak dlouho po úderu je pěst zpátky u brady.

**Jak se pozná:** Váha 20 % technického skóre.

[`RETURN_FAST` = 250](../src/analysis/grading.ts#L18), [`RETURN_SLOW` = 800](../src/analysis/grading.ts#L19) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="rotation"></a>Rotace ramen

O kolik se linie ramen otočí do úderu: síla jde z nohou a trupu, ne z paže.

**Jak se pozná:** Váha 20 % technického skóre.

**Co nerozliší (experimentální):** Otočení ramen se čte z jejich hloubky, nejslabší osy modelu pózy.

[`ROTATION_MIN` = 5](../src/analysis/grading.ts#L21), [`ROTATION_FULL` = 25](../src/analysis/grading.ts#L22) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="cover"></a>Kryt druhé ruky

Podíl času úderu, kdy druhá ruka zůstala u brady.

**Jak se pozná:** Váha 20 % technického skóre.

[`GUARD_REACH` = 0.45](../src/analysis/shadowbox.ts#L69) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="speed"></a>Rychlost

Nejvyšší rychlost zápěstí během úderu.

**Jak se pozná:** Váha 15 % technického skóre.

**Co nerozliší (experimentální):** Model pózy vyhlazuje rychlé pohyby, takže skutečná rychlost pěsti je vyšší.

[`SPEED_SLOW` = 1.5](../src/analysis/grading.ts#L24), [`SPEED_FAST` = 4](../src/analysis/grading.ts#L25) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="ppm"></a>Údery za minutu (punches per minute)

Tempo z posledních deseti úderů.

[`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Technické skóre](#score)

### <a id="guardShare"></a>Čas v gardě (guard share)

Podíl času mezi údery, kdy jsou obě ruce u brady.

[`GUARD_REACH` = 0.45](../src/analysis/shadowbox.ts#L69), [`GUARD_GRACE` = 1500](../src/analysis/shadowbox.ts#L67) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown) · [Kryt druhé ruky](#cover)

### <a id="heldS"></a>Výdrž v planku (plank hold time)

Sekundy, kdy ramena, boky a kotníky drží jednu linii. Když se linie zlomí, čas stojí a po toleranci padne chyba; s rovnou linií čas zase běží.

**Jak se pozná:** Úhel rameno–bok–kotník na straně, kterou kamera vidí lépe.

**Co nerozliší:** Mezera mezi snímky se započítá nejvýš do limitu; zaseklá kamera plank nedrží.

[`PLANK_LINE` = 160](../content/thresholds/PLANK_LINE.json#L4), [`PLANK_PROOF` = 1000](../content/thresholds/PLANK_PROOF.json#L4) · [`src/analysis/plank.ts`](../src/analysis/plank.ts) · [plank-plankts](recognition.md#plank-plankts) · [Propadlé boky v planku](#plankSag) · [Zvednuté boky v planku](#plankPike)

## Známky

### <a id="grade-1"></a>Známka 1: výborně

Průměrné technické skóre kola aspoň 85 bodů.

[`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="grade-2"></a>Známka 2: chvalitebně

Průměrné technické skóre kola od 70 do 84 bodů.

[`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="grade-3"></a>Známka 3: dobře

Průměrné technické skóre kola od 55 do 69 bodů.

[`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="grade-4"></a>Známka 4: dostatečně

Průměrné technické skóre kola od 40 do 54 bodů.

[`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

### <a id="grade-5"></a>Známka 5: nedostatečně

Průměrné technické skóre kola od 0 do 39 bodů.

[`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

## Hodnosti

### <a id="rank-novacek"></a>Nováček

Každý začíná tady: stačí první hodnocený úder.

[`RANK_RECENT` = 5](../src/analysis/grading.ts#L140) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score) · [Učeň](#rank-ucen)

### <a id="rank-ucen"></a>Učeň

Pár set úderů a technika, která drží aspoň na polovinu bodů. Aspoň 200 hodnocených úderů za celou historii a průměrné skóre aspoň 50 v posledních 5 hodnocených trénincích.

[`RANK_RECENT` = 5](../src/analysis/grading.ts#L140) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score) · [Amatér](#rank-amater)

### <a id="rank-amater"></a>Amatér

Tisíc úderů a forma, která se drží i na konci kola. Aspoň 1000 hodnocených úderů za celou historii a průměrné skóre aspoň 60 v posledních 5 hodnocených trénincích.

[`RANK_RECENT` = 5](../src/analysis/grading.ts#L140) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score) · [Borec](#rank-borec)

### <a id="rank-borec"></a>Borec

Tři tisíce úderů, rotace i návrat do gardy jako zvyk. Aspoň 3000 hodnocených úderů za celou historii a průměrné skóre aspoň 70 v posledních 5 hodnocených trénincích.

[`RANK_RECENT` = 5](../src/analysis/grading.ts#L140) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score) · [Mistr techniky](#rank-mistr)

### <a id="rank-mistr"></a>Mistr techniky

Osm tisíc úderů s formou, která se dá ukazovat. Aspoň 8000 hodnocených úderů za celou historii a průměrné skóre aspoň 80 v posledních 5 hodnocených trénincích.

[`RANK_RECENT` = 5](../src/analysis/grading.ts#L140) · [`src/analysis/grading.ts`](../src/analysis/grading.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Technické skóre](#score)

## Pojmy

### <a id="rep"></a>Opakování (rep)

Jeden klik: z horní polohy dolů, dokud loket dost neklesne, a zpátky nahoru do propnutí. Klik bez dolní polohy se nepočítá.

**Jak se pozná:** Loket pod 100° a potom znovu nad 150°.

[`PUSHUP_DOWN` = 100](../content/thresholds/PUSHUP_DOWN.json#L4), [`PUSHUP_UP` = 150](../content/thresholds/PUSHUP_UP.json#L4) · [`src/analysis/pushups.ts`](../src/analysis/pushups.ts) · [push-ups-pushupsts](recognition.md#push-ups-pushupsts) · [Mělký klik](#shallow) · [Série](#set) · algoglyph: [Counting repetitions with hysteresis](https://korczis.github.io/algoglyph/#/p/rep-counting)

### <a id="circle"></a>Kruh (arm circle)

Jedna celá otáčka natažené paže kolem ramene, dopředu nebo dozadu. Počítá se, až zápěstí oběhne celý kruh.

[`CIRCLE_RADIUS` = 0.6](../content/thresholds/CIRCLE_RADIUS.json#L4), [`CIRCLING_SPEED` = 2](../content/thresholds/CIRCLING_SPEED.json#L4), [`ARMS_STRAIGHT` = 145](../content/thresholds/ARMS_STRAIGHT.json#L4) · [`src/analysis/armCircles.ts`](../src/analysis/armCircles.ts) · [arm-circles-armcirclests](recognition.md#arm-circles-armcirclests) · [Pokrčené paže](#bentArms) · [Malé kruhy](#smallCircles) · [Série](#set) · algoglyph: [Lissajous figures and phase](https://korczis.github.io/algoglyph/#/p/lissajous)

### <a id="set"></a>Série (set)

Opakování za sebou bez pauzy. Plán u kliků říká počet v každé sérii (6 + 6 + 5), u točení rukama délku dopředu a dozadu.

[`src/workout/program.ts`](../src/workout/program.ts) · [phases](routine.md#phases) · [Opakování](#rep) · [Pauza](#rest) · [Progrese](#progression)

### <a id="round"></a>Kolo (round)

Časově vymezený úsek stínového boxu. V zápase trvá kolo tři minuty a po něm je minuta pauzy; plány začínají kratšími koly.

[`src/workout/program.ts`](../src/workout/program.ts) · [phases](routine.md#phases) · [Pauza](#rest) · [Údery za minutu](#ppm) · [Garda](#guard)

### <a id="rest"></a>Pauza (rest)

Odpočinek mezi sériemi a koly. Počítá se zvlášť od práce; čekání na potvrzení mezi cviky (nasazení rukavic) se nepočítá do ničeho.

[`src/workout/program.ts`](../src/workout/program.ts) · [phases](routine.md#phases) · [Série](#set) · [Kolo](#round)

### <a id="guard"></a>Garda (guard)

Krytý postoj: obě pěsti u brady, lokty u těla. Z gardy úder vychází a do ní se vrací; teprve návrat do gardy úder dokončí.

[`GUARD_REACH` = 0.45](../src/analysis/shadowbox.ts#L69), [`GUARD_GRACE` = 1500](../src/analysis/shadowbox.ts#L67) · [`src/analysis/shadowbox.ts`](../src/analysis/shadowbox.ts) · [shadowboxing-shadowboxts](recognition.md#shadowboxing-shadowboxts) · [Spadlý kryt](#guardDown) · [Čas v gardě](#guardShare) · [Kolo](#round)

### <a id="recognition"></a>Rozpoznání cviku (exercise recognition)

Trenér pozná cvik sám: když důkaz pro jeden cvik chvíli vydrží, otevře záznam; když cvik ustane, záznam zavře a uloží do deníku.

**Jak se pozná:** Důkaz musí vydržet 800 ms; 6 s bez cviku záznam zavře.

[`DETECT_HOLD` = 800](../src/analysis/coach.ts#L14), [`END_IDLE` = 6000](../src/analysis/coach.ts#L20) · [`src/analysis/coach.ts`](../src/analysis/coach.ts) · [which-exercise-coachts](recognition.md#which-exercise-coachts) · [Bod těla](#landmark) · [Deník](#journal)

### <a id="landmark"></a>Bod těla (landmark)

Jeden z 33 bodů, které model MediaPipe Pose najde na těle: nos, ramena, lokty, zápěstí, boky, kolena, kotníky, paty, špičky a další. Analyzátory čtou 17 z nich.

[`src/vision/types.ts`](../src/vision/types.ts) · [presence-bodyts](recognition.md#presence-bodyts) · [Viditelnost](#visibility) · [Záběr](#framing) · [Filtr One Euro](#oneEuro) · algoglyph: [Filtering a tracked landmark, compared](https://korczis.github.io/algoglyph/#/p/landmark-filters)

### <a id="visibility"></a>Viditelnost (visibility)

Jak moc si je model jistý, že bod opravdu vidí, od 0 do 1. Bod pod hranicí se bere jako neviděný a nic se z něj nesoudí.

[`LINE_VISIBILITY` = 0.5](../content/thresholds/LINE_VISIBILITY.json#L4), [`SEEN_VISIBILITY` = 0.5](../src/vision/framing.ts#L11) · [`src/analysis/geometry.ts`](../src/analysis/geometry.ts) · [presence-bodyts](recognition.md#presence-bodyts) · [Bod těla](#landmark) · [Záběr](#framing)

### <a id="framing"></a>Záběr (framing)

Kontrola před tréninkem: kamera vidí celé tělo a klouby, které cvik potřebuje, a úhel pohledu cviku sedí, třeba kliky z boku. Když ne, řekne jednu opravu.

[`EDGE` = 0.02](../src/vision/framing.ts#L13), [`CENTRE_BAND` = 0.22](../src/vision/framing.ts#L25), [`MIN_SHOULDERS` = 0.08](../src/vision/framing.ts#L23) · [`src/vision/framing.ts`](../src/vision/framing.ts) · [framing-srcvisionframingts](recognition.md#framing-srcvisionframingts) · [Bod těla](#landmark) · [Viditelnost](#visibility)

### <a id="fps"></a>Snímková frekvence (frame rate)

Kolik snímků za sekundu model zpracuje. Rychlý úder trvá desetiny sekundy, takže při nízké frekvenci z něj kamera vidí jen pár snímků.

**Jak se pozná:** Pod 20 snímků za sekundu se údery nepočítají (počet by ujel víc, než dovoluje rozpočet chyby) a pod 20 se neopravuje technika. Pod 24 se údery nehodnotí.

[`SCORE_MIN_FPS` = 24](../src/analysis/quality.ts#L8), [`SIGNAL_FRAMES` = 60](../src/analysis/quality.ts#L12) · [`src/analysis/quality.ts`](../src/analysis/quality.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Odezva](#latency) · [Technické skóre](#score) · [Pojistka vstupu](#inputGate)

### <a id="inputGate"></a>Pojistka vstupu (quality gate)

Když kamera nevidí kloub, podle kterého se cvik počítá, nebo je na cvik moc pomalá, nic se nepočítá ani neopravuje. Když by byla špatně jen rada, počítá se dál a zastaví se jen opravy. Trénink ukazuje proč.

**Jak se pozná:** Co s tím, řekne nahlas nejvýš jednou za 10 sekund.

[`JITTER_MAX` = 0.05](../src/analysis/gate.ts#L50), [`JITTER_PUNCH` = 0.1](../src/analysis/gate.ts#L53), [`RATE_MS` = 2000](../src/analysis/gate.ts#L41), [`RESUME_MS` = 1000](../src/analysis/gate.ts#L47) · [`src/analysis/gate.ts`](../src/analysis/gate.ts) · [the-quality-gate-gatets](recognition.md#the-quality-gate-gatets) · [Viditelnost](#visibility) · [Snímková frekvence](#fps) · [Záběr](#framing)

### <a id="latency"></a>Odezva (latency)

Čas od snímku z kamery po hotovou pózu. Měří se 95. percentil z posledních snímků, aby jeden pomalý snímek nerozhodl.

**Jak se pozná:** Nad 100 ms se údery počítají, ale nehodnotí.

[`SCORE_MAX_LATENCY` = 100](../src/analysis/quality.ts#L10), [`SIGNAL_FRAMES` = 60](../src/analysis/quality.ts#L12) · [`src/analysis/quality.ts`](../src/analysis/quality.ts) · [grading-gradingts](recognition.md#grading-gradingts) · [Snímková frekvence](#fps) · [Technické skóre](#score)

### <a id="oneEuro"></a>Filtr One Euro (One Euro filter)

Vyhlazení polohy bodů: když se bod hýbe pomalu, filtr potlačí chvění; když rychle, pustí pohyb skoro bez zpoždění. Běží v jádře psaném v Rustu. Údery se čtou ještě před filtrem, protože úder přímo do kamery by zploštil.

[`src/kernel/index.ts`](../src/kernel/index.ts) · [the-filter](wasm.md#the-filter) · [Bod těla](#landmark) · [Odezva](#latency) · algoglyph: [Biquad filters, poles and zeros](https://korczis.github.io/algoglyph/#/p/biquad-filters) · algoglyph: [The One Euro filter](https://korczis.github.io/algoglyph/#/p/one-euro-filter) · algoglyph: [Filtering a tracked landmark, compared](https://korczis.github.io/algoglyph/#/p/landmark-filters)

### <a id="progression"></a>Progrese (progression)

Plán roste den po dni: víc práce, víc kliků nebo kratší pauzy. Odlehčený den mezi těžšími je součást progrese, ne krok zpátky.

[`src/workout/plans.ts`](../src/workout/plans.ts) · [training-plans](routine.md#training-plans) · [Série](#set) · [Kolo](#round) · [Pauza](#rest)

### <a id="warmup"></a>Rozcvička (warm-up)

Lehký pohyb před hlavní prací: kruhy rukama nebo panáky. Rozhýbe ramena a kotníky a ukáže, jestli tě kamera vidí celého. Plány jí začínají.

[`src/workout/plans.ts`](../src/workout/plans.ts) · [training-plans](routine.md#training-plans) · [Kruh](#circle) · [Záběr](#framing) · [Kolo](#round)

### <a id="interval"></a>Interval (interval)

Úsek práce a úsek pauzy, které se střídají podle hodin, třeba 40 s práce a 20 s pauzy. Čím kratší pauza proti práci, tím těžší trénink při stejném počtu kol.

[`src/workout/program.ts`](../src/workout/program.ts) · [phases](routine.md#phases) · [Kolo](#round) · [Pauza](#rest) · [Progrese](#progression)

### <a id="hold"></a>Výdrž (isometric hold)

Práce bez pohybu: svaly drží polohu, třeba plank. Nepočítají se opakování, ale sekundy, a jen ty, kdy je tělo rovné.

**Jak se pozná:** Linie ramena–boky–kotníky nad 160°.

[`PLANK_LINE` = 160](../content/thresholds/PLANK_LINE.json#L4), [`PLANK_GRACE` = 600](../content/thresholds/PLANK_GRACE.json#L4) · [`src/analysis/plank.ts`](../src/analysis/plank.ts) · [plank-plankts](recognition.md#plank-plankts) · [Propadlé boky v planku](#plankSag) · [Zvednuté boky v planku](#plankPike) · [Série](#set)

### <a id="range"></a>Rozsah pohybu (range of motion)

Jak daleko se kloub v opakování ohne a zase natáhne. Aplikace počítá jen opakování, která dojdou až dolů; mělké ohlásí jako chybu.

**Jak se pozná:** Dole nejvýš: klik loket 100°, dřep koleno 100°, výpad přední koleno 105°.

[`PUSHUP_DOWN` = 100](../content/thresholds/PUSHUP_DOWN.json#L4), [`SQUAT_DOWN` = 100](../content/thresholds/SQUAT_DOWN.json#L4), [`LUNGE_DOWN` = 105](../content/thresholds/LUNGE_DOWN.json#L4) · [`src/analysis/squats.ts`](../src/analysis/squats.ts) · [squats-squatsts](recognition.md#squats-squatsts) · [lunges-lungests](recognition.md#lunges-lungests) · [push-ups-pushupsts](recognition.md#push-ups-pushupsts) · [Opakování](#rep) · [Mělký klik](#shallow) · [Mělký dřep](#shallowSquat) · [Mělký výpad](#lungeShallow) · algoglyph: [A joint angle from three noisy landmarks](https://korczis.github.io/algoglyph/#/p/joint-angle)

### <a id="deload"></a>Odlehčený den (deload)

Den s menším objemem mezi těžšími. Tělo se přizpůsobuje při odpočinku, ne při práci; cvič čistě a nic nedoháněj.

[`src/workout/plans.ts`](../src/workout/plans.ts) · [training-plans](routine.md#training-plans) · [Progrese](#progression) · [Pauza](#rest)

### <a id="journal"></a>Deník (journal)

Každý trénink je jeden záznam v tomto prohlížeči. Uložení je idempotentní: opakované uložení téhož tréninku nic nezdvojí.

[`src/store/journal.ts`](../src/store/journal.ts) · [one-record](routine.md#one-record) · [Rozpoznání cviku](#recognition) · [Progrese](#progression)
<!-- boxer:derived:end entries -->

## See also

- [Recognition rules](recognition.md): how each signal is read, and how the rules are tested.
- [The routine and its accounting](routine.md): where the counted punches go.
- [Testing](testing.md): the suites that hold these rules.
- [Biomechanics](biomechanics.md): every metric with its formula, unit and limits.
