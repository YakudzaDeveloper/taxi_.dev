// Oddiy va yengil SVG grafiklar (kutubxonasiz). Ustunga bosilsa — qiymati ko'rinadi.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { t } from './lib/i18n';

export interface Series {
  name: string;
  color: string; // CSS rang, masalan var(--s1)
}

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

/** Ustunning yuqori burchaklari 4px yumaloq, pastki qismi to'g'ri. */
function barPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

export function ChartCard(props: { title: string; children: ComponentChildren; table?: ComponentChildren; right?: ComponentChildren }) {
  const [table, setTable] = useState(false);
  return (
    <div class="card chart-card">
      <div class="head">
        <div class="t">{props.title}</div>
        <div class="row" style={{ gap: '4px' }}>
          {props.right}
          {props.table && (
            <button class="link-btn" onClick={() => setTable(!table)}>
              {table ? t('show_chart') : t('show_table')}
            </button>
          )}
        </div>
      </div>
      {table ? props.table : props.children}
    </div>
  );
}

export function Legend(props: { series: Series[] }) {
  if (props.series.length < 2) return null;
  return (
    <div class="legend">
      {props.series.map((s) => (
        <span key={s.name}>
          <i style={{ background: s.color }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

export function BarChart(props: { labels: string[]; values: number[][]; series: Series[]; labelEvery?: number; height?: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 340;
  const H = props.height || 170;
  const padL = 26;
  const padB = 22;
  const padT = 8;
  const n = props.labels.length;
  const totals = props.labels.map((_, i) => props.values.reduce((a, s) => a + (s[i] || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const plotW = W - padL - 4;
  const plotH = H - padB - padT;
  const slot = plotW / Math.max(1, n);
  const bw = Math.min(24, Math.max(4, slot * 0.62));
  const ticks = [0, max / 2, max];
  const every = props.labelEvery || (n > 16 ? 3 : n > 9 ? 2 : 1);

  return (
    <div class="chart">
      <Legend series={props.series} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        <g class="grid">
          {ticks.map((v) => {
            const y = padT + plotH - (v / max) * plotH;
            return (
              <g key={v}>
                <line x1={padL} x2={W} y1={y} y2={y} />
                <text x={padL - 5} y={y + 4} text-anchor="end">
                  {Math.round(v)}
                </text>
              </g>
            );
          })}
        </g>
        {props.labels.map((lab, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          let acc = 0;
          const segs = props.series.map((s, k) => {
            const v = props.values[k][i] || 0;
            const h = (v / max) * plotH;
            const y = padT + plotH - acc - h;
            acc += h + (h > 0 ? 2 : 0); // 2px oraliq
            const isTop = props.values.slice(k + 1).every((arr) => !(arr[i] > 0));
            return v > 0 ? (
              isTop ? (
                <path key={k} d={barPath(x, y, bw, h, 4)} fill={s.color} opacity={sel === null || sel === i ? 1 : 0.45} />
              ) : (
                <rect key={k} x={x} y={y} width={bw} height={h} fill={s.color} opacity={sel === null || sel === i ? 1 : 0.45} />
              )
            ) : null;
          });
          return (
            <g key={i}>
              {segs}
              {i % every === 0 && (
                <text x={x + bw / 2} y={H - 6} text-anchor="middle">
                  {lab}
                </text>
              )}
              <rect class="hit" x={padL + i * slot} y={0} width={slot} height={H} onClick={() => setSel(sel === i ? null : i)} />
            </g>
          );
        })}
      </svg>
      <div class="tip">
        {sel === null
          ? '👆'
          : `${props.labels[sel]}: ${props.series.map((s, k) => `${props.series.length > 1 ? `${s.name} ` : ''}${props.values[k][sel] || 0}`).join(' · ')}`}
      </div>
    </div>
  );
}

export function DataTable(props: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table class="table num">
      <thead>
        <tr>
          {props.head.map((h, i) => (
            <th key={i} class={i ? 'r' : ''}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} class={j ? 'r' : ''}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function HBars(props: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  if (!props.rows.length) return <div class="hint center">{t('no_data')}</div>;
  return (
    <div>
      {props.rows.map((r) => (
        <div class="hbar" key={r.label}>
          <div class="ellipsis" style={{ fontWeight: 600 }}>
            {r.label}
          </div>
          <div class="row" style={{ gap: 0 }}>
            <div class="bar" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, maxWidth: '58%' }} />
            <span class="val num">{r.sub || r.value}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function SplitBar(props: { parts: { label: string; value: number; color: string }[] }) {
  const total = props.parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <div class="hint center">{t('no_data')}</div>;
  return (
    <div>
      <div class="split">
        {props.parts.map((p) =>
          p.value > 0 ? (
            <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }}>
              {p.value / total >= 0.12 ? `${Math.round((p.value / total) * 100)}%` : ''}
            </div>
          ) : null,
        )}
      </div>
      <div class="legend" style={{ marginTop: '10px', fontSize: '15px', color: 'var(--text)' }}>
        {props.parts.map((p) => (
          <span key={p.label}>
            <i style={{ background: p.color }} />
            {p.label}: <b>{p.value}</b> ({Math.round((p.value / total) * 100)}%)
          </span>
        ))}
      </div>
    </div>
  );
}
