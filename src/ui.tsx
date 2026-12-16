// Umumiy interfeys bo'laklari: tugmalar, kartalar, ro'yxatlar, yulduzlar, joylar va h.k.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t, sum } from './lib/i18n';
import { haptic, setBackButton } from './lib/tg';
import { back } from './lib/router';
import { prettyPhone, telHref } from '../shared/core';
import { toast } from './lib/store';
import { ApiError } from './lib/api';

export function Screen(props: { title?: string; sub?: string; children: ComponentChildren; backTo?: string | false; class?: string }) {
  useEffect(() => {
    if (props.backTo === false) setBackButton(null);
    else setBackButton(() => back(props.backTo || '/'));
    return () => setBackButton(null);
  }, [props.backTo]);
  return (
    <div class={`screen ${props.class || ''}`}>
      {props.title && <div class="title">{props.title}</div>}
      {props.sub && <div class="subtitle">{props.sub}</div>}
      {props.children}
    </div>
  );
}

type BtnKind = 'primary' | 'ok' | 'danger' | 'ghost' | 'card-btn' | '';
export function Btn(props: {
  kind?: BtnKind;
  onClick?: () => unknown | Promise<unknown>;
  children: ComponentChildren;
  disabled?: boolean;
  small?: boolean;
  xl?: boolean;
  href?: string;
  type?: 'button' | 'submit';
}) {
  const [busy, setBusy] = useState(false);
  const cls = `btn ${props.kind || ''} ${props.small ? 'small' : ''} ${props.xl ? 'xl' : ''}`;
  if (props.href) {
    return (
      <a class={cls} href={props.href} onClick={() => haptic('light')}>
        {props.children}
      </a>
    );
  }
  return (
    <button
      type={props.type || 'button'}
      class={cls}
      disabled={props.disabled || busy}
      onClick={async () => {
        if (!props.onClick) return;
        haptic('light');
        try {
          const r = props.onClick();
          if (r && typeof (r as any).then === 'function') {
            setBusy(true);
            await r;
          }
        } catch (e) {
          showError(e);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <span class="spin" /> : props.children}
    </button>
  );
}

export function showError(e: unknown) {
  haptic('error');
  if (e instanceof ApiError) {
    if (e.code === 'offline') toast(t('offline'));
    else toast(e.message);
  } else {
    console.error(e);
    toast(t('error_generic'));
  }
}

export function BottomBar(props: { children: ComponentChildren }) {
  return (
    <div class="bottom-bar">
      <div class="inner btns">{props.children}</div>
    </div>
  );
}

export function Card(props: { children: ComponentChildren; kind?: string; tight?: boolean; onClick?: () => void; style?: JSX.CSSProperties }) {
  return (
    <div class={`card ${props.kind || ''} ${props.tight ? 'tight' : ''}`} onClick={props.onClick} style={props.style}>
      {props.children}
    </div>
  );
}

export function Item(props: {
  icon?: ComponentChildren;
  title: ComponentChildren;
  sub?: ComponentChildren;
  end?: ComponentChildren;
  onClick?: () => void;
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      class={`item ${props.selected ? 'selected' : ''}`}
      onClick={() => {
        if (props.onClick) {
          haptic('light');
          props.onClick();
        }
      }}
    >
      {props.icon !== undefined && <div class="ico">{props.icon}</div>}
      <div class="main">
        <div class="t1 ellipsis">{props.title}</div>
        {props.sub && <div class="t2">{props.sub}</div>}
      </div>
      {props.end !== undefined && <div class="end">{props.end}</div>}
    </button>
  );
}

export function Badge(props: { kind?: string; children: ComponentChildren }) {
  return <span class={`badge ${props.kind || ''}`}>{props.children}</span>;
}

export function Seats(props: { total: number; booked: number; big?: boolean }) {
  const dots: JSX.Element[] = [];
  for (let i = 0; i < props.total; i++) dots.push(<i key={i} class={i < props.booked ? '' : 'free'} />);
  return (
    <span class={`seats ${props.big ? 'big' : ''}`} aria-label={`${props.booked}/${props.total}`}>
      {dots}
    </span>
  );
}

export function Stepper(props: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div class="stepper">
      <button type="button" disabled={props.value <= props.min} onClick={() => (haptic('light'), props.onChange(props.value - 1))}>
        −
      </button>
      <div class="val num">{props.value}</div>
      <button type="button" disabled={props.value >= props.max} onClick={() => (haptic('light'), props.onChange(props.value + 1))}>
        +
      </button>
    </div>
  );
}

export function Switch(props: { on: boolean; onChange: (v: boolean) => void }) {
  return <button type="button" class={`switch ${props.on ? 'on' : ''}`} aria-pressed={props.on} onClick={() => (haptic('medium'), props.onChange(!props.on))} />;
}

export function Seg<T extends string>(props: { value: T; options: { value: T; label: ComponentChildren }[]; onChange: (v: T) => void }) {
  return (
    <div class="seg">
      {props.options.map((o) => (
        <button key={o.value} type="button" class={o.value === props.value ? 'on' : ''} onClick={() => (haptic('light'), props.onChange(o.value))}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field(props: { label: ComponentChildren; children: ComponentChildren }) {
  return (
    <label class="field">
      <span class="label">{props.label}</span>
      {props.children}
    </label>
  );
}

export function Input(props: {
  value: string | number;
  onInput: (v: string) => void;
  placeholder?: string;
  type?: string;
  inputMode?: 'numeric' | 'tel' | 'text' | 'decimal';
  multiline?: boolean;
  maxLength?: number;
}) {
  if (props.multiline) {
    return (
      <textarea
        class="input"
        value={props.value as string}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        onInput={(e) => props.onInput((e.target as HTMLTextAreaElement).value)}
      />
    );
  }
  return (
    <input
      class="input"
      value={props.value}
      type={props.type || 'text'}
      inputMode={props.inputMode}
      placeholder={props.placeholder}
      maxLength={props.maxLength}
      onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
    />
  );
}

export function NumInput(props: { value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <div class="row">
      <input
        class="input num"
        inputMode="numeric"
        value={props.value ? String(props.value) : ''}
        placeholder="0"
        onInput={(e) => props.onChange(Number((e.target as HTMLInputElement).value.replace(/[^\d.]/g, '')) || 0)}
      />
      {props.suffix && <span class="hint" style={{ minWidth: '40px' }}>{props.suffix}</span>}
    </div>
  );
}

export function Stars(props: { value: number; onChange?: (v: number) => void }) {
  return (
    <div class="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" class={n <= props.value ? 'on' : ''} onClick={() => props.onChange && (haptic('medium'), props.onChange(n))} aria-label={`${n}`}>
          ⭐
        </button>
      ))}
    </div>
  );
}

export function RatingText(props: { value: number | null | undefined }) {
  if (!props.value) return null;
  return <span>⭐ {props.value.toFixed(1)}</span>;
}

export function CallBtn(props: { phone: string | null | undefined; label?: string; small?: boolean }) {
  if (!props.phone) return null;
  return (
    <Btn kind="ok" href={telHref(props.phone)} small={props.small}>
      {props.small ? (
        props.label || t('call')
      ) : (
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2 }}>
          <span>{props.label || t('call')}</span>
          <span class="num" style={{ fontWeight: 500, fontSize: '15px', opacity: 0.92 }}>
            {prettyPhone(props.phone)}
          </span>
        </span>
      )}
    </Btn>
  );
}

export function Empty(props: { icon: string; title: string; sub?: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <div class="e">{props.icon}</div>
      <div class="t">{props.title}</div>
      {props.sub && <div class="mt">{props.sub}</div>}
      {props.children && <div class="mt">{props.children}</div>}
    </div>
  );
}

export function Skeleton(props: { n?: number }) {
  return (
    <div class="stack">
      {Array.from({ length: props.n || 3 }).map((_, i) => (
        <div key={i} class="skeleton" />
      ))}
    </div>
  );
}

export function Price(props: { value: number }) {
  return <span class="num">{sum(props.value)}</span>;
}

export function initials(name: string) {
  return (name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
}

export function DriverCard(props: { d: any; phone?: string | null }) {
  const d = props.d;
  if (!d) return null;
  return (
    <Card>
      <div class="driver-card">
        <div class="avatar">{initials(d.full_name || d.name || '')}</div>
        <div class="grow">
          <div class="card-title">{d.full_name || d.name}</div>
          <div class="hint">
            {[d.car_model, d.car_color].filter(Boolean).join(', ')} {d.rating ? <RatingText value={d.rating} /> : null}
          </div>
          {d.car_plate && (
            <div style={{ marginTop: '6px' }}>
              <span class="plate">{d.car_plate}</span>
            </div>
          )}
        </div>
      </div>
      {props.phone && (
        <div class="mt">
          <CallBtn phone={props.phone} />
        </div>
      )}
    </Card>
  );
}

/** Har N soniyada yangilab turish (ekran ko'rinib turganda) */
export function usePoll(fn: () => void, ms: number, deps: unknown[] = []) {
  useEffect(() => {
    fn();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') fn();
    }, ms);
    const vis = () => document.visibilityState === 'visible' && fn();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Har soniyada qayta chizish (taymerlar uchun) */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function mmss(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
