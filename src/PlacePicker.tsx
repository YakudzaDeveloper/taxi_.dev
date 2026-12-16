// Mahalla/ovul tanlash: qidiruv + «Joylashuvimni yuborish»
import { useMemo, useState } from 'preact/hooks';
import { t } from './lib/i18n';
import { getLocation, haptic } from './lib/tg';
import { useStore, toast } from './lib/store';
import { haversineKm } from '../shared/core';
import { Btn, Item } from './ui';

export interface PickedPoint {
  placeId?: number | null;
  lat?: number | null;
  lng?: number | null;
  text: string;
}

export function PlacePicker(props: { onPick: (p: PickedPoint) => void; allowLocation?: boolean; selectedId?: number | null; exclude?: number | null }) {
  const st = useStore();
  const [qText, setQ] = useState('');
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const places = st.catalog?.places || [];

  const list = useMemo(() => {
    const qq = qText.trim().toLowerCase();
    let arr = places.filter((p) => p.id !== props.exclude && (!qq || `${p.name} ${p.landmark}`.toLowerCase().includes(qq)));
    if (me) {
      arr = arr
        .map((p) => ({ ...p, d: p.lat != null && p.lng != null ? haversineKm(me, { lat: p.lat, lng: p.lng }) : 999 }))
        .sort((a: any, b: any) => a.d - b.d);
    }
    return arr as any[];
  }, [places, qText, me, props.exclude]);

  return (
    <div>
      {props.allowLocation !== false && (
        <Btn
          kind="card-btn"
          onClick={async () => {
            const loc = await getLocation();
            if (!loc) {
              toast(t('location_fail'));
              return;
            }
            haptic('success');
            setMe(loc);
            props.onPick({ lat: loc.lat, lng: loc.lng, text: t('my_location_label') });
          }}
        >
          {t('my_location')}
        </Btn>
      )}
      <div class="search mt">
        <input class="input" value={qText} placeholder={`🔎 ${t('search_place')}`} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      {list.length ? (
        <div class="list">
          {list.map((p) => (
            <Item
              key={p.id}
              icon="🏘️"
              title={p.name}
              sub={p.landmark || undefined}
              end={p.d != null && p.d < 900 ? `${p.d.toFixed(1)} ${t('km')}` : undefined}
              selected={props.selectedId === p.id}
              onClick={() => props.onPick({ placeId: p.id, text: p.name, lat: p.lat, lng: p.lng })}
            />
          ))}
        </div>
      ) : (
        <div class="empty">{t('no_places')}</div>
      )}
    </div>
  );
}
