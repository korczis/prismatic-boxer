import { kindRates, reactionBars, type Pad } from '../ar/judge';
import { PAD_KINDS, PADS, padName, type PadKind } from '../ar/pads';
import { ecInit, themeTokens } from './charts';

/**
 * The live charts of a drill (REGISTRY ar-reaction and ar-accuracy): a bar per pad, lime for a
 * hit at its reaction time, grey at the pad's whole time for a miss, with that time as a line;
 * and the hit rate of each pad type. A click on a pad's bar opens the pad, on a type's bar the
 * type's explanation.
 */
export function mountArCharts(
  reactionEl: HTMLElement, accuracyEl: HTMLElement,
  pick: { pad(index: number): void; kind(kind: PadKind): void },
) {
  const reaction = ecInit(reactionEl);
  const accuracy = ecInit(accuracyEl);
  reaction?.chart.on('click', (e) => pick.pad((e.data as { index: number }).index));
  accuracy?.chart.on('click', (e) => pick.kind((e.data as { kind: PadKind }).kind));
  const axis = (tk: ReturnType<typeof themeTokens>) => ({ axisLabel: { color: tk.muted },
    splitLine: { lineStyle: { color: tk.grid } } });
  return {
    update(pads: readonly Pad[], ttl: number) {
      const tk = themeTokens();
      const bars = reactionBars(pads);
      reaction?.set({
        grid: { left: 48, right: 12, top: 20, bottom: 28 },
        tooltip: { trigger: 'item' },
        xAxis: { type: 'category', data: bars.map((b) => b.name), axisLabel: { color: tk.muted } },
        yAxis: { type: 'value', name: 'ms', max: ttl, ...axis(tk) },
        series: [{
          type: 'bar',
          name: 'Reakce',
          data: bars.map((b) => ({ value: b.value, index: b.index,
            itemStyle: { color: b.hit ? tk.accent : tk.muted } })),
          markLine: { silent: true, symbol: 'none', data: [{ yAxis: ttl }],
            lineStyle: { color: tk.ink, type: 'dashed' }, label: { color: tk.ink } },
        }],
      });
      const rates = kindRates(pads);
      accuracy?.set({
        grid: { left: 48, right: 12, top: 20, bottom: 28 },
        tooltip: { trigger: 'item' },
        xAxis: { type: 'category', data: rates.map((r) => `${PADS[r.kind].number} ${padName(
          r.kind)}`),
        axisLabel: { color: tk.muted, interval: 0, width: 70, overflow: 'truncate' } },
        yAxis: { type: 'value', name: '%', max: 100, ...axis(tk) },
        series: [{
          type: 'bar',
          name: 'Úspěšnost',
          data: rates.map((r) => ({ value: r.rate ?? 0, kind: r.kind,
            itemStyle: { color: tk.palette[PAD_KINDS.indexOf(r.kind)] } })),
        }],
      });
    },
    dispose() {
      reaction?.dispose();
      accuracy?.dispose();
    },
  };
}
