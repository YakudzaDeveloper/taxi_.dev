// Excel fayl yasash (safarlar va vznoslar)
import ExcelJS from 'exceljs';
import { q } from './db.js';
import { ridesForExport } from './stats.js';
import { feeTable } from './fees.js';
import { getSettings } from './settings.js';
import { cityName, type Lang } from './i18n.js';
import { TZ_OFFSET_MIN } from '../shared/core.js';

function local(d: any): Date | null {
  if (!d) return null;
  // Excel vaqt zonasini bilmaydi — Toshkent vaqtini «sof» sana sifatida yozamiz
  return new Date(new Date(d).getTime() + TZ_OFFSET_MIN * 60000);
}

function styleSheet(ws: ExcelJS.Worksheet) {
  ws.getRow(1).font = { bold: true, color: { argb: 'FF000000' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFD54F' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.columns.forEach((c) => {
    if (c.numFmt === undefined && (c.key || '').match(/price|income|total|balance|paid|amount/)) c.numFmt = '# ##0';
  });
}

export async function exportTrips(lang: Lang, days: number | null): Promise<Uint8Array> {
  const s = await getSettings();
  const { local: orders, ic } = await ridesForExport(days);
  const wb = new ExcelJS.Workbook();
  wb.creator = s.parkName;

  const ws1 = wb.addWorksheet('Tuman ichi');
  ws1.columns = [
    { header: '#', key: 'id', width: 7 },
    { header: 'Sana', key: 'created_at', width: 18, style: { numFmt: 'dd.mm.yyyy hh:mm' } },
    { header: 'Holati', key: 'status', width: 12 },
    { header: 'Qayerdan', key: 'from_text', width: 24 },
    { header: 'Qayerga', key: 'to_text', width: 24 },
    { header: 'Km', key: 'distance_km', width: 7 },
    { header: 'Narx', key: 'price', width: 10, style: { numFmt: '# ##0' } },
    { header: 'Kutish', key: 'wait_price', width: 10, style: { numFmt: '# ##0' } },
    { header: 'Jami', key: 'final_price', width: 10, style: { numFmt: '# ##0' } },
    { header: 'Yo‘lovchi', key: 'passenger_name', width: 18 },
    { header: 'Telefon', key: 'passenger_phone', width: 15 },
    { header: 'Haydovchi', key: 'driver_name', width: 20 },
    { header: 'Mashina', key: 'car_plate', width: 13 },
    { header: 'Manba', key: 'source', width: 8 },
    { header: 'Namuna', key: 'is_demo', width: 8 },
  ];
  for (const o of orders) ws1.addRow({ ...o, created_at: local(o.created_at), is_demo: o.is_demo ? 'ha' : '' });
  styleSheet(ws1);

  const ws2 = wb.addWorksheet('Shaharlararo');
  ws2.columns = [
    { header: '#', key: 'id', width: 7 },
    { header: 'Jo‘nash', key: 'depart_at', width: 18, style: { numFmt: 'dd.mm.yyyy hh:mm' } },
    { header: 'Holati', key: 'status', width: 12 },
    { header: 'Yo‘nalish', key: 'route', width: 26 },
    { header: 'Joylar', key: 'seats_total', width: 8 },
    { header: 'Yo‘lovchilar', key: 'passengers', width: 12 },
    { header: 'Posilka', key: 'parcels', width: 9 },
    { header: '«Kelmadi»', key: 'no_shows', width: 10 },
    { header: 'Tushum', key: 'income', width: 11, style: { numFmt: '# ##0' } },
    { header: 'Haydovchi', key: 'driver_name', width: 20 },
    { header: 'Mashina', key: 'car_plate', width: 13 },
    { header: 'Namuna', key: 'is_demo', width: 8 },
  ];
  const home = cityName(s.homeName, lang);
  for (const r of ic) {
    const city = cityName(r.city, lang);
    ws2.addRow({ ...r, depart_at: local(r.depart_at), route: r.direction === 'in' ? `${city} → ${home}` : `${home} → ${city}`, is_demo: r.is_demo ? 'ha' : '' });
  }
  styleSheet(ws2);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export async function exportFees(): Promise<Uint8Array> {
  const s = await getSettings();
  const table = await feeTable();
  const wb = new ExcelJS.Workbook();
  wb.creator = s.parkName;
  const ws = wb.addWorksheet('Vznoslar');
  ws.columns = [
    { header: 'Haydovchi', key: 'full_name', width: 24 },
    { header: 'Mashina', key: 'car_plate', width: 13 },
    { header: 'Telefon', key: 'phone', width: 15 },
    { header: 'Jami to‘langan', key: 'paid', width: 15, style: { numFmt: '# ##0' } },
    { header: 'Shu hafta to‘lagan', key: 'paid_week', width: 17, style: { numFmt: '# ##0' } },
    { header: 'Balans (+ oldindan / − qarz)', key: 'balance', width: 26, style: { numFmt: '# ##0' } },
    { header: 'Oxirgi to‘lov', key: 'last_payment', width: 18, style: { numFmt: 'dd.mm.yyyy hh:mm' } },
    { header: 'Holat', key: 'state', width: 10 },
  ];
  for (const r of table.rows) {
    const row = ws.addRow({ ...r, last_payment: local(r.last_payment), state: r.balance < 0 ? 'QARZ' : 'OK' });
    row.getCell('state').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r.balance < 0 ? 'FFFFCDD2' : 'FFC8E6C9' } };
  }
  styleSheet(ws);

  const ws2 = wb.addWorksheet('To‘lovlar tarixi');
  ws2.columns = [
    { header: 'Sana', key: 'created_at', width: 18, style: { numFmt: 'dd.mm.yyyy hh:mm' } },
    { header: 'Haydovchi', key: 'full_name', width: 24 },
    { header: 'Turi', key: 'kind', width: 12 },
    { header: 'Summa', key: 'amount', width: 12, style: { numFmt: '# ##0' } },
    { header: 'Hafta', key: 'week_start', width: 12 },
    { header: 'Izoh', key: 'note', width: 20 },
  ];
  const hist = await q(
    `select f.*, d.full_name from fee_ledger f join drivers d on d.user_id = f.driver_id order by f.created_at desc limit 5000`,
  );
  for (const h of hist) {
    ws2.addRow({
      ...h,
      created_at: local(h.created_at),
      kind: h.kind === 'payment' ? 'To‘lov' : 'Hisoblandi',
      week_start: h.week_start ? new Date(h.week_start).toISOString().slice(0, 10) : '',
    });
  }
  styleSheet(ws2);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
