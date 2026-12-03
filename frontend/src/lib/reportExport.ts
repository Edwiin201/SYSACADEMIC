export interface ReportColumn {
  label: string
  key: string
  align?: 'left' | 'right'
}

/** Descarga la tabla como archivo CSV (sin librerías, vía Blob). */
export function exportReportCsv(filename: string, columns: ReportColumn[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [
    columns.map((c) => esc(c.label)).join(','),
    ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(',')),
  ].join('\r\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/** Abre una nueva pestaña con la tabla formateada para imprimir. */
export function openReportPrint(opts: {
  institution: string
  title: string
  subtitle?: string
  columns: ReportColumn[]
  rows: Record<string, unknown>[]
}) {
  const { institution, title, subtitle, columns, rows } = opts
  const folio = `RP-${Date.now().toString(36).toUpperCase()}`
  const hoy = new Date().toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' })
  const th = columns
    .map((c) => `<th style="text-align:${c.align === 'right' ? 'right' : 'left'}">${c.label}</th>`)
    .join('')
  const tr = rows
    .map(
      (r) =>
        `<tr>${columns
          .map(
            (c) =>
              `<td style="text-align:${c.align === 'right' ? 'right' : 'left'}">${String(r[c.key] ?? '—')}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('')
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 36px; }
  .doc { max-width: 900px; margin: 0 auto; }
  .head { text-align: center; border-bottom: 3px double #111; padding-bottom: 12px; margin-bottom: 22px; }
  .head .nombre { font-size: 19px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
  .head .org { font-size: 13px; margin-top: 4px; }
  h1 { text-align: center; font-size: 20px; text-transform: uppercase; letter-spacing: 3px; margin: 24px 0 4px; }
  .sub { text-align: center; font-size: 13px; margin-bottom: 22px; color: #333; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  thead th { border-bottom: 2px solid #111; padding: 7px 8px; text-transform: uppercase; font-size: 10.5px; letter-spacing: .5px; }
  tbody td { border-bottom: 1px solid #ccc; padding: 6px 8px; }
  .foot { margin-top: 30px; font-size: 11.5px; color: #444; border-top: 1px solid #ccc; padding-top: 8px; display: flex; justify-content: space-between; }
  .print { display: block; margin: 28px auto 0; padding: 10px 26px; font-size: 14px; cursor: pointer; }
  @media print { .print { display: none; } body { padding: 10mm; } }
</style></head><body>
<div class="doc">
  <div class="head"><div class="nombre">${institution}</div><div class="org">Secretaría Académica — SYS ACADEMIC</div></div>
  <h1>${title}</h1>
  ${subtitle ? `<p class="sub">${subtitle}</p>` : ''}
  <table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>
  <div class="foot"><span>${rows.length} registro(s)</span><span>Folio: ${folio} · Emitido el ${hoy}</span></div>
  <button class="print" onclick="window.print()">Imprimir reporte</button>
</div>
</body></html>`
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(html)
  w.document.close()
}