import { LOGO, MSIGS, NAME, PT, STY } from '../constants';
import { AppSettings, InspectionReport, ProductionColumn, ProductionReport } from '../types';
import {
  calc,
  cellEval,
  colLetter,
  DEFAULT_READ_COLS,
  esc,
  fd,
  getReadingVals,
  iso,
  normalizeMs,
  stripSerialPrefix,
  today,
} from './aql';

export function pgSize(settings: AppSettings): { w: number; h: number } {
  return settings.paper === 'Letter' ? { w: 612, h: 792 } : { w: 595, h: 842 };
}

export function fname(r: InspectionReport, ext: string): string {
  return (
    ('Inspection_' + (r.no || r.buyer || 'report') + '_' + (r.order || r.style || ''))
      .replace(/[^\w-]+/g, '_')
      .replace(/_+$/, '') +
    '.' +
    ext
  );
}

export function dl(b: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}

export async function shareFile(f: File, title: string): Promise<'shared' | 'downloaded' | 'aborted'> {
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try {
      await navigator.share({ files: [f], title });
      return 'shared';
    } catch (e: any) {
      if (e?.name === 'AbortError') return 'aborted';
    }
  }
  dl(f, f.name);
  return 'downloaded';
}

export function logoSrc(settings: AppSettings): string {
  return settings.hdLogo === 'none'
    ? ''
    : settings.hdLogo === 'custom' && settings.logo
      ? settings.logo
      : LOGO;
}

export function nameHtml(settings: AppSettings, h: number, fs: number): string {
  if (settings.hdName === 'text' && settings.company) {
    const fontFam = settings.hdFont === 'sans' ? 'Arial,sans-serif' : 'Georgia,serif';
    return `<div style="font:700 ${fs}px ${fontFam};line-height:1.1">${esc(settings.company)}</div>`;
  }
  if (settings.hdName === 'image' && settings.nameImg) {
    return `<img src="${settings.nameImg}" style="height:${h}px;display:block" alt="">`;
  }
  if (settings.hdName === 'orig') {
    return `<img src="${NAME}" style="height:${h}px;display:block" alt="">`;
  }
  return '';
}

export function hdrHtml(settings: AppSettings): string {
  const lg = logoSrc(settings);
  const nm = nameHtml(settings, 26, 20);
  const ad = settings.address ? `<div class="ad">${esc(settings.address)}</div>` : '';
  return `<div class="hd">${lg ? `<img src="${lg}" style="height:40px" alt="">` : ''}${nm}</div>${ad}`;
}

export const PCSS = `.pp{width:794px;background:#fff;color:#000;font:11.5px/1.25 Arial,"Noto Sans Bengali",sans-serif}.pp *{box-sizing:border-box}.pp .fp,.pp .pg{padding:14px 20px}.pp .pg{overflow:hidden}.pp .fi{display:block}@media print{.pp .fp,.pp .pg,.pp .pgl{break-after:page}.pp>*:last-child{break-after:auto}}.pp table{border-collapse:collapse;width:100%}.pp td,.pp th{border:1.25px solid #000;padding:2px 5px;vertical-align:middle}.pp .at td,.pp .at th{padding:0 5px;line-height:1.18}.pp .bx{display:inline-block;min-width:26px;height:15px;border:1.25px solid #000;text-align:center;line-height:13px;font-weight:700;vertical-align:middle;margin:0 4px}.pp .hd{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:2px}.pp .ad{text-align:center;margin-top:1px;font-size:11px}.pp .ln{margin:4px 0;display:flex;align-items:center;gap:5px;flex-wrap:wrap}.pp .c{text-align:center}.pp .hl td{background:#ffe9a8}.pp .gp{display:grid;grid-template-columns:1fr 1fr;gap:10px}.pp .gp figure{margin:0;border:1.2px solid #000;background:#fff;display:flex;flex-direction:column;overflow:hidden}.pp .gp img{width:100%;object-fit:contain;border-bottom:1.2px solid #000;background:#fafafa}.pp .ptbl{width:100%;border-collapse:collapse;font-size:9.5px;table-layout:fixed}.pp .ptbl td,.pp .ptbl th{border:1px solid #000;padding:2px 4px;line-height:1.15;word-break:break-word}.pp .ptbl th{background:#f1f5f9;font-weight:700;text-align:left}.pp .sgs{display:flex;gap:14px;margin-top:6px}.pp .sgs div{flex:1;text-align:center;font-weight:700}.pp .sgs i{display:block;height:38px;border-bottom:1.25px solid #000;margin-bottom:2px}.pp .sgs img{height:36px;max-width:100%}.pp .pgl{width:1123px;height:794px;padding:12px 16px;overflow:hidden}.pp .ms{table-layout:fixed;border-collapse:collapse;width:100%}.pp .ms td,.pp .ms th{border:1.2px solid #000;padding:0 2px;text-align:center;overflow:hidden;white-space:nowrap}.pp .hdt td{height:28px;font-size:11px;padding:0 5px}.pp .ms .l{text-align:left}.pp .mt{font-size:9.5px}.pp .mt td{height:20px}.pp .mt th{height:20px;font-size:10px;color:#000;font-weight:700}.pp .mt tr.h2 th{height:26px;font-size:8.5px;line-height:1}.pp .ms th.spec-col,.pp .ms td.spec-col{border-left:2.6px solid #000 !important;border-right:2.6px solid #000 !important;background:#f8fafc;font-weight:700}.pp .ms tr.h2 th.spec-col{border-top:2px solid #000 !important}.pp .ms tr.last-spec td.spec-col{border-bottom:2.6px solid #000 !important}.pp .ms td.out{color:#c00;font-weight:700;outline:1.5px solid #c00;outline-offset:-2px}.pp .mnote{margin-top:5px;min-height:28px;font-size:11px}.pp .sgm{display:flex;gap:22px;margin-top:5px}.pp .sgm div{flex:1;text-align:center;font-weight:700;font-size:10px}.pp .sgm i{display:block;height:26px;border-bottom:1.2px solid #000;margin-bottom:2px}.pp .sgm img{height:24px;max-width:100%}.pp .mft{display:flex;justify-content:space-between;margin-top:6px}.pp .bxx{border:1.3px solid #000;padding:2px 10px;font-weight:700;font-size:11px}`;

export function msSheet(r: InspectionReport, settings: AppSettings): string {
  const m = normalizeMs(r.ms, (r as any).meas);
  const rc = m.readCols || DEFAULT_READ_COLS;
  const NR = 24;
  const hasContent =
    m.force ||
    m.pts.some(
      (p) =>
        p.n ||
        p.s.some((z) => z.spec || getReadingVals(z, rc).some((v) => v !== ''))
    );
  if (!hasContent) return '';

  const np = Math.max(1, Math.ceil(m.pts.length / NR));
  const tt =
    r.type || r.typeOther
      ? esc(String(r.type || r.typeOther).toUpperCase()) + ' : INSPECTION REPORT'
      : 'INSPECTION REPORT';
  const lg = logoSrc(settings);
  const nm = nameHtml(settings, 22, 17);

  // Split sizes across horizontal chunks if there are too many columns for 1123px landscape width
  const totalColsPerSize = 1 + rc;
  const availPx = 1087 - 200; // 1123 - 36 padding - (24 + 176) fixed cols = 887px
  const maxSizesPerPage = Math.max(1, Math.min(m.sizes.length, Math.floor(availPx / (totalColsPerSize * 28))));
  const sizeChunks: { start: number; count: number }[] = [];
  for (let sStart = 0; sStart < m.sizes.length; sStart += maxSizesPerPage) {
    sizeChunks.push({
      start: sStart,
      count: Math.min(maxSizesPerPage, m.sizes.length - sStart),
    });
  }

  let h = '';
  for (let g = 0; g < np; g++) {
    for (let scIdx = 0; scIdx < sizeChunks.length; scIdx++) {
      const chunk = sizeChunks[scIdx];
      const last = g === np - 1 && scIdx === sizeChunks.length - 1;
      const chunkSizes = m.sizes.slice(chunk.start, chunk.start + chunk.count);
      const colSpan = 1 + rc;

      // Dynamically distribute column width neatly across 887px
      const specW = Math.max(34, Math.min(48, Math.floor(887 / (chunk.count * (1 + rc * 0.85)))));
      const readW = Math.max(24, Math.min(40, Math.floor((887 / chunk.count - specW) / rc)));

      h += `<div class="pgl"><table class="ms hdt"><colgroup><col style="width:17%"><col style="width:20%"><col style="width:29%"><col style="width:34%"></colgroup><tr><td class="l"><b>DATE :</b> ${fd(r.date)}</td><td class="l"><b>BUYER :</b> ${esc(r.buyer)}</td><td rowspan="2" class="c"><div style="display:flex;align-items:center;justify-content:center;gap:6px">${lg ? `<img src="${lg}" style="height:44px" alt="">` : ''}<div style="text-align:left">${nm}<div style="font-size:8.5px;line-height:1.25;margin-top:2px">${esc(settings.msAddress)}<br>${esc(settings.msPhone)}</div></div></div></td><td class="l"><b style="font-size:13px">${tt}</b></td></tr><tr><td class="l"><b>INSPECTED BY :</b> ${esc(r.by)}</td><td class="l"><b>STYLE NO. :</b> ${esc(r.style)}${r.order ? ` &#160; <b>ORDER :</b> ${esc(r.order)}` : ''}</td><td class="l"><b>LINE NO. :</b> ${esc(m.line)} &#160; <span style="font-size:9px">(${esc(m.unit.toUpperCase())})</span></td></tr></table>`;

      h += `<table class="ms mt"><colgroup><col style="width:24px"><col style="width:176px">${chunkSizes
        .map(
          () =>
            `<col style="width:${specW}px">${Array(rc)
              .fill(`<col style="width:${readW}px">`)
              .join('')}`
        )
        .join('')}</colgroup>`;

      h += `<tr><th rowspan="2">SL<br>NO.</th><th rowspan="2">MEASUREMENT POINT</th>${chunkSizes
        .map((s) => `<th colspan="${colSpan}" class="l"><b>SIZE</b> ${esc(s)}</th>`)
        .join('')}</tr>`;

      h += `<tr class="h2">${chunkSizes
        .map(
          () =>
            `<th class="spec-col">Actual<br>Meas</th>${Array.from(
              { length: rc },
              (_, ri) => `<th>${colLetter(ri)}</th>`
            ).join('')}`
        )
        .join('')}</tr>`;

      for (let i = 0; i < NR; i++) {
        const p = m.pts[g * NR + i];
        const rowCls = i === NR - 1 ? ' class="last-spec"' : '';
        h += `<tr${rowCls}><td>${p ? g * NR + i + 1 : ''}</td><td class="l">${p ? esc(stripSerialPrefix(p.n)) : ''}</td>${chunkSizes
          .map((_, localIdx) => {
            const k = chunk.start + localIdx;
            const z = p ? p.s[k] : undefined;
            const ev = p ? cellEval(p, z, rc) : [];
            const vals = getReadingVals(z, rc);
            return (
              `<td class="spec-col">${z ? esc(z.spec) : ''}</td>` +
              vals
                .map(
                  (v, j) => `<td${ev[j] === 'out' ? ' class="out"' : ''}>${z ? esc(v) : ''}</td>`
                )
                .join('')
            );
          })
          .join('')}</tr>`;
      }

      h += `</table>${
        last
          ? `<div class="mnote"><b>NOTE / COMMENT :</b> ${esc(m.note).replace(/\n/g, '<br>')}</div><div class="sgm">${MSIGS.map(
              ([k, l]) =>
                `<div><i>${r.sig && r.sig[k] ? `<img src="${r.sig[k]}" alt="">` : ''}</i>${l}</div>`
            ).join('')}</div>`
          : ''
      }<div class="mft"><span class="bxx">${esc(settings.formRev)}</span><span class="bxx">${esc(settings.formCode)}</span></div></div>`;
    }
  }
  return h;
}

export function extraPages(r: InspectionReport, ph: number, settings: AppSettings): string {
  let h = msSheet(r, settings);
  const tt = 'font-size:15px;display:block;margin-bottom:8px';
  const CT = r.cartons || [];
  const cn = (k: string) => CT.filter((x) => x.res === k).length;
  for (let i = 0; i < CT.length; i += 26) {
    h += `<div class="pg" style="height:${ph}px"><b style="${tt}">Carton-wise Inspection${i ? ' (continued)' : ''}${r.no ? ' - ' + esc(r.no) : ''}</b><table><tr><th style="width:6%">No</th><th>Carton No</th><th>Pcs</th><th>Critical</th><th>Major</th><th>Minor</th><th style="width:10%">Result</th><th>Remark</th></tr>${CT.slice(
      i,
      i + 26
    )
      .map(
        (x, j) =>
          `<tr><td class="c">${i + j + 1}</td><td><b>${esc(x.no)}</b></td><td class="c">${esc(x.pcs)}</td><td class="c">${esc(x.c)}</td><td class="c">${esc(x.ma)}</td><td class="c">${esc(x.mi)}</td><td class="c"><b>${esc(x.res)}</b></td><td>${esc(x.rem)}</td></tr>`
      )
      .join('')}</table>${
      i + 26 >= CT.length
        ? `<p style="margin-top:8px">Cartons: <b>${CT.length}</b> &#160; Pass: <b>${cn('Pass')}</b> &#160; Fail: <b>${cn('Fail')}</b> &#160; Hold: <b>${cn('Hold')}</b></p>`
        : ''
    }</div>`;
  }
  return h;
}

export function paper(r: InspectionReport, settings: AppSettings): string {
  const c = calc(r, settings.holdLimit);
  const P = pgSize(settings);
  const ph = Math.round((794 * P.h) / P.w);
  const B = (x: unknown) => `<b>${esc(x)}</b>`;
  const bx = (o: boolean) => `<span class="bx">${o ? '✓' : ''}</span>`;
  const L = (l: string, x: unknown) => `${l} :- ${B(x)}`;
  const rows = [...(r.defects || []).filter((d) => d.d || d.c || d.ma || d.mi)];
  while (rows.length < 6) rows.push({ d: '', c: '', ma: '', mi: '' });

  let h = `<div class="pp"><style>${PCSS}</style><div class="fp" style="height:${ph}px;overflow:hidden"><div class="fi">
${hdrHtml(settings)}
${
  r.no || r.reinsp || r.final
    ? `<div style="display:flex;justify-content:space-between;font-size:11px"><span>${r.reinsp ? 'Re-inspection of ' + esc(r.reinsp) : ''}</span><span>${r.final ? 'FINAL ' + fd(iso(new Date(r.finalAt || Date.now()))) + ' | ' : ''}Report No: ${esc(r.no)}</span></div>`
    : ''
}
<div class="ln"><span>Type of Inspection :-</span>${bx(r.type === 'Inline')}Inline${bx(r.type === 'Pre Final')}Pre Final${bx(r.type === 'Final')}Final${bx(!!r.typeOther)}${esc(r.typeOther)}</div>
<table><tr><td colspan="2" style="width:56%">${L('Buyer', r.buyer)}</td><td>${L('Inspection Date', fd(r.date))}</td></tr>
<tr><td colspan="2">${L('Order No', r.order)}</td><td>${L('Inspected By', r.by)}</td></tr>
<tr><td colspan="2">${L('Style No', r.style)}</td><td>${L('Contact Person', r.contact)}</td></tr>
<tr><td colspan="2">${L('Item', r.item)}</td><td>${L('Merchandiser', r.merch)}</td></tr>
<tr><td>${L('Order Quantity', r.oqty)}</td><td>${L('Offer Qty', r.offer)}</td><td>${L('Start Time', r.start)}</td></tr>
<tr><td>${L('Extra Qty', r.extra)}</td><td>${L('Short Qty', r.short)}</td><td>${L('Finish Time', r.finish)}</td></tr></table>
<div class="ln" style="justify-content:space-between"><span><b>Inspection Level AQL.</b> &#160; <b>Major-${esc(r.aqlMa || '2.5')}.</b> &#160; <b>Minor-${esc(r.aqlMi || '4.0')}.</b> &#160; <b>Critical-0.</b></span><span><b>GSM</b> Required <span class="bx" style="min-width:64px">${esc(r.gsmReq)}</span> Found <span class="bx" style="min-width:64px">${esc(r.gsmFound)}</span></span></div>
<div class="ln"><b>Confirmed P.P Sample Available for inspection</b>${bx(r.pp === 'Yes')}Yes${bx(r.pp === 'No')}No</div>
<b>Styling-</b><table>${[0, 1, 2, 3, 4]
    .map(
      (i) =>
        '<tr>' +
        [0, 5, 10]
          .map((o) => {
            const n = STY[i + o];
            const s = r.sty?.[n];
            return `<td><b>${n}</b></td><td class="c" style="width:8%"><b>${s === 'ok' ? '✓' : s === 'no' ? '✗' : ''}</b></td>`;
          })
          .join('') +
        '</tr>'
    )
    .join('')}</table>
<table class="at" style="margin-top:5px"><tr><th colspan="6">Single Sampling AQL Table</th></tr><tr><th style="text-align:left">Lot Quantity</th><th>Sample Size</th><th>AQL-1.5</th><th>AQL-2.5</th><th>AQL-4.0</th><th>AQL-6.5</th></tr>${PT.map(
    (x) =>
      `<tr class="${c.prow === x ? 'hl' : ''}"><td><b>${x[0]}-${x[1] >= 1e12 ? 'Above' : x[1]}</b></td><td class="c">${x[2]}</td><td class="c">${x[3]}</td><td class="c">${x[4]}</td><td class="c">${x[5]}</td><td class="c">${x[6]}</td></tr>`
  ).join('')}</table>
<table style="margin-top:5px"><tr><th style="text-align:left;width:55%">Defect Description :-</th><th>Critical</th><th>Major</th><th>Minor</th></tr>${rows
    .map(
      (x) =>
        `<tr><td style="height:18px">${esc(x.d)}</td><td class="c">${esc(x.c)}</td><td class="c">${esc(x.ma)}</td><td class="c">${esc(x.mi)}</td></tr>`
    )
    .join('')}
<tr><td style="text-align:right"><b>Total Defect Found</b></td><td class="c"><b>${c.c}</b></td><td class="c"><b>${c.ma}</b></td><td class="c"><b>${c.mi}</b></td></tr>
<tr><td style="text-align:right"><b>Total Defect Allowed</b></td><td class="c"><b>0</b></td><td class="c"><b>${esc(c.allowMa)}</b></td><td class="c"><b>${esc(c.allowMi)}</b></td></tr>
<tr><td colspan="4"><b>Lot Size :-</b> ${esc(r.lot)} &#160;&#160;&#160;&#160; <b>Sample Size :-</b> ${esc(c.sample)}</td></tr>
<tr><td colspan="4"><b>Carton No :-</b> ${esc(r.carton)}</td></tr>
<tr><td colspan="4" style="height:52px;vertical-align:top"><b>Comments &amp; Action :-</b><br>${esc(r.comments).replace(/\n/g, '<br>')}</td></tr>
<tr><td colspan="4"><b>Result of Inspection :-</b> ${bx(r.result === 'Pass')}Pass${bx(r.result === 'Fail')}Fail${bx(r.result === 'Hold')}Hold</td></tr></table>
<div class="sgs">${[
    ['prep', 'Prepared By'],
    ['fini', 'Fini. Inch'],
    ['pm', 'P.M'],
    ['qm', 'Q.M'],
  ]
    .map(
      ([k, l]) =>
        `<div><i>${r.sig?.[k] ? `<img src="${r.sig[k]}" alt="">` : ''}</i>${l}</div>`
    )
    .join('')}</div></div></div>`;

  h += extraPages(r, ph, settings);

  const PH = (r.photos || []).filter((p) => p.src);
  const cols = (settings.ppp || 6) <= 2 ? 1 : 2;
  const iw = (754 - (cols - 1) * 10) / cols;
  const ih = Math.round(iw * (settings.pbox === '1:1' ? 0.88 : 9 / 16));
  const fh = ih + 62;
  const mxr = Math.max(1, Math.floor((ph - 34 - 28 + 10) / (fh + 10)));
  const per = Math.min(settings.ppp || 6, mxr * cols);
  for (let i = 0; i < PH.length; i += per) {
    h += `<div class="pg" style="height:${ph}px"><b style="font-size:14px;display:block;margin-bottom:6px">Defect Photos${i ? ' (continued)' : ''}</b><div class="gp" style="grid-template-columns:${cols === 1 ? '1fr' : '1fr 1fr'}">${PH.slice(
      i,
      i + per
    )
      .map(
        (p, j) =>
          `<figure style="height:${fh}px"><img src="${p.src}" style="height:${ih}px" alt=""><table class="ptbl"><tr><th style="width:16%">Photo #</th><td style="width:14%"><b>${i + j + 1}</b></td><th style="width:20%">Severity</th><td style="width:50%"><b>${esc(p.sev || '-')}</b></td></tr><tr><th>Defect</th><td colspan="3">${esc(p.def || '-')}</td></tr><tr><th>Note</th><td colspan="3">${esc(p.cap || '-')}</td></tr></table></figure>`
      )
      .join('')}</div></div>`;
  }

  const BL = r.barcodes || [];
  for (let i = 0; i < BL.length; i += 30) {
    h += `<div class="pg" style="height:${ph}px"><b style="font-size:15px;display:block;margin-bottom:8px">Scanned Barcodes${i ? ' (continued)' : ''}${r.no ? ' - ' + esc(r.no) : ''}</b><table><tr><th style="width:7%">No</th><th>Barcode</th><th>Source</th><th>Note</th><th style="width:11%">Time</th></tr>${BL.slice(
      i,
      i + 30
    )
      .map(
        (b, j) =>
          `<tr><td class="c">${i + j + 1}</td><td><b>${esc(b.code)}</b></td><td>${esc(b.src)}</td><td>${esc(b.note)}</td><td class="c">${esc(b.time)}</td></tr>`
      )
      .join('')}</table></div>`;
  }

  return h + '</div>';
}

export function fitPage(root: HTMLElement | null): void {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('.fp').forEach((fp) => {
    const fi = fp.querySelector<HTMLElement>('.fi');
    if (!fi) return;
    fi.style.zoom = '';
    const av = fp.clientHeight - 28;
    const h = fi.scrollHeight;
    if (h > av) {
      fi.style.zoom = ((av / h) * 0.985).toFixed(4);
    }
  });
}

export async function htmlToCanvas(
  html: string,
  W: number,
  K: number
): Promise<HTMLCanvasElement> {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0';
  host.innerHTML = html;
  document.body.appendChild(host);
  try {
    await new Promise((r) => setTimeout(r, 120));
    const el = host.firstElementChild as HTMLElement;
    const H = el.offsetHeight;
    const xml = new XMLSerializer().serializeToString(el);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * K}" height="${H * K}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    const c = document.createElement('canvas');
    c.width = W * K;
    c.height = H * K;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    host.remove();
  }
}

export function cvBytes(c: HTMLCanvasElement, q: number): Uint8Array {
  const b = atob(c.toDataURL('image/jpeg', q).split(',')[1]);
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

export interface PdfPageInput {
  data: Uint8Array;
  w: number;
  h: number;
  P?: { w: number; h: number };
}

export function makePDF(pages: PdfPageInput[], P: { w: number; h: number }): Blob {
  const enc = new TextEncoder();
  const parts: (Uint8Array | string)[] = [];
  const offs: number[] = [];
  let len = 0;

  const add = (x: Uint8Array | string) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    len += b.length;
  };
  const obj = (id: number, f: () => void) => {
    offs[id] = len;
    add(id + ' 0 obj\n');
    f();
    add('\nendobj\n');
  };

  const n = pages.length;
  add('%PDF-1.4\n');
  obj(1, () => add('<</Type/Catalog/Pages 2 0 R>>'));
  obj(2, () =>
    add(`<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => 3 + 3 * i + ' 0 R').join(' ')}]>>`)
  );

  pages.forEach((p, i) => {
    const Z = p.P || P;
    const id = 3 + 3 * i;
    const hp = (Z.w * p.h) / p.w;
    const cs = `q ${Z.w} 0 0 ${hp.toFixed(2)} 0 ${(Z.h - hp).toFixed(2)} cm /I Do Q`;
    obj(id, () =>
      add(
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${Z.w} ${Z.h}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`
      )
    );
    obj(id + 1, () => add(`<</Length ${cs.length}>>\nstream\n${cs}\nendstream`));
    obj(id + 2, () => {
      add(
        `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.data.length}>>\nstream\n`
      );
      add(p.data);
      add('\nendstream');
    });
  });

  const xr = len;
  const tot = 3 * n + 3;
  add(`xref\n0 ${tot}\n0000000000 65535 f \n`);
  for (let i = 1; i < tot; i++) add(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  add(`trailer\n<</Size ${tot}/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export async function pdfBlob(r: InspectionReport, settings: AppSettings): Promise<Blob> {
  const P = pgSize(settings);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0';
  host.innerHTML = paper(r, settings);
  document.body.appendChild(host);
  try {
    const el = host.firstElementChild as HTMLElement;
    await new Promise((f) => setTimeout(f, 150));
    fitPage(el);
    const pages: PdfPageInput[] = [];
    for (const k of [...el.children].filter((c) => c.tagName === 'DIV')) {
      const land = k.classList.contains('pgl');
      const W = land ? 1123 : 794;
      const w = document.createElement('div');
      const sty = document.createElement('style');
      w.className = 'pp';
      w.style.width = W + 'px';
      sty.textContent = PCSS;
      w.appendChild(sty);
      w.appendChild(k.cloneNode(true));
      const c = await htmlToCanvas(w.outerHTML, W, 2);
      pages.push({
        data: cvBytes(c, 0.88),
        w: c.width,
        h: c.height,
        P: land ? { w: P.h, h: P.w } : P,
      });
    }
    return makePDF(pages, P);
  } finally {
    host.remove();
  }
}

export function summaryText(r: InspectionReport, holdLimit: boolean): string {
  const c = calc(r, holdLimit);
  return `Inspection Report - M. M. Knitwear Ltd.\nNo: ${r.no}\nBuyer: ${r.buyer}\nOrder: ${r.order}  Style: ${r.style}\nItem: ${r.item}\nDate: ${fd(r.date)}  Type: ${r.type || r.typeOther}\nLot ${r.lot} / Sample ${c.sample}\nCritical ${c.c}, Major ${c.ma}/${c.allowMa}, Minor ${c.mi}/${c.allowMi}\nResult: ${r.result || 'Pending'}\nComments: ${r.comments}`;
}

export function exportReportsCsv(rs: InspectionReport[], holdLimit: boolean): void {
  const q = (v: unknown) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const h = [
    'Report No',
    'Date',
    'Type',
    'Buyer',
    'Order',
    'Style',
    'Item',
    'Order Qty',
    'Lot',
    'Sample',
    'Critical',
    'Major',
    'Major allowed',
    'Minor',
    'Minor allowed',
    'Result',
    'Inspected By',
    'Comments',
  ];
  const L = rs.map((r) => {
    const c = calc(r, holdLimit);
    return [
      r.no,
      r.date,
      r.type || r.typeOther,
      r.buyer,
      r.order,
      r.style,
      r.item,
      r.oqty,
      r.lot,
      c.sample,
      c.c,
      c.ma,
      c.allowMa,
      c.mi,
      c.allowMi,
      r.result,
      r.by,
      r.comments,
    ]
      .map(q)
      .join(',');
  });
  dl(
    new Blob(['\ufeff' + [h.map(q).join(','), ...L].join('\r\n')], { type: 'text/csv' }),
    'MMK_reports_' + today() + '.csv'
  );
}

// Production Document Helpers
export const NUM_PROD_COLS = [
  'qty',
  'cutting',
  'print',
  'input',
  'output',
  'qc',
  'finishing',
  'carton',
];

export const pn = (v: unknown): number => {
  const x = parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
  return isNaN(x) ? 0 : x;
};

export const fmtN = (n: number): string =>
  Number.isInteger(n) ? n.toLocaleString('en-US') : n.toFixed(2);

export const pct = (v: number, q: number): string =>
  q > 0 ? Math.round((v * 100) / q) + '%' : '-';

export function ptot(rows: Record<string, string>[]): Record<string, number> {
  const o: Record<string, number> = {};
  NUM_PROD_COLS.forEach((k) => {
    o[k] = rows.reduce((a, r) => a + pn(r[k]), 0);
  });
  return o;
}

export function balTxt(r: Record<string, string>): string {
  if (String(r.qty || '') === '' && String(r.output || '') === '') return '';
  return fmtN(pn(r.qty) - pn(r.output));
}

export const PDCSS = `.pd{color:#493744;font:12px/1.35 Arial,sans-serif;padding:14px}.pd h2,.pd h3,.pd h4{margin:3px 0;text-align:center}.pd h2{font-size:22px}.pd table{width:100%;border-collapse:collapse;margin-top:10px}.pd th,.pd td{border:1px solid #f3cbdc;padding:6px 4px;text-align:center;word-break:break-word}.pd th{background:#ffe1ed;white-space:nowrap}.pd tfoot td{font-weight:700;background:#fff0f6}`;

export function prodDocHtml(
  prd: ProductionReport,
  settings: AppSettings,
  rows: Record<string, string>[],
  start: number,
  W: number | null,
  bg: string,
  tot: boolean
): string {
  const co = settings.hdName === 'text' && settings.company ? settings.company : 'MM KNITWEAR LTD.';
  const C: ProductionColumn[] = (prd.cols || []).filter((c) => c.type !== 'photo');
  const hasK = (k: string) => (prd.cols || []).some((c) => c.key === k);
  const bal = hasK('qty') && hasK('output');
  const T = ptot(prd.rows);
  const q = T.qty;
  const li = C.findIndex((c) => !NUM_PROD_COLS.includes(c.key));
  const footHtml = tot
    ? `<tfoot><tr class="tot"><td>${li < 0 ? 'TOTAL' : ''}</td>${C.map((c, i) => `<td>${i === li ? 'TOTAL' : NUM_PROD_COLS.includes(c.key) ? fmtN(T[c.key]) : ''}</td>`).join('')}${bal ? `<td>${fmtN(T.qty - T.output)}</td>` : ''}</tr><tr class="pc"><td></td>${C.map((c, i) => `<td>${i === li ? '% OF ORDER' : NUM_PROD_COLS.includes(c.key) && c.key !== 'qty' ? pct(T[c.key], q) : ''}</td>`).join('')}${bal ? `<td>${pct(T.qty - T.output, q)}</td>` : ''}</tr></tfoot>`
    : '';

  return `<div class="pd" style="${W ? 'width:' + W + 'px;' : ''}background:${bg}"><style>${PDCSS}</style><h2>${esc(co)}</h2><h3>PRODUCTION REPORT</h3>${prd.title ? `<h3>${esc(prd.title)}</h3>` : ''}<h4>Date: ${fd(prd.date)}</h4><table><thead><tr><th>SL</th>${C.map((c) => `<th>${esc(c.label)}</th>`).join('')}${bal ? '<th>BAL.</th>' : ''}</tr></thead><tbody>${rows
    .map(
      (r, i) =>
        `<tr><td><b>${start + i + 1}</b></td>${C.map((c) => `<td>${esc(r[c.key])}</td>`).join('')}${bal ? `<td>${balTxt(r)}</td>` : ''}</tr>`
    )
    .join('')}</tbody>${footHtml}</table></div>`;
}
