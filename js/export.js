/* export.js — genera un archivo Excel (SpreadsheetML) sin depender de librerías externas,
   para que funcione sin conexión a internet. Se abre con Excel, Google Sheets o LibreOffice. */
(function () {
  const U = () => window.App.Util;

  function escXml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function cell(value, styleId, type) {
    const isNum = typeof value === 'number' && isFinite(value);
    type = type || (isNum ? 'Number' : 'String');
    const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
    return `<Cell${styleAttr}><Data ss:Type="${type}">${escXml(value)}</Data></Cell>`;
  }

  function row(cells) {
    return `<Row>${cells.join('')}</Row>`;
  }

  function worksheet(name, rows, colWidths) {
    const cols = (colWidths || []).map((w) => `<Column ss:Width="${w}"/>`).join('');
    return `<Worksheet ss:Name="${escXml(name)}"><Table>${cols}${rows.join('')}</Table></Worksheet>`;
  }

  const STYLES = `
    <Style ss:ID="header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1F3864" ss:Pattern="Solid"/></Style>
    <Style ss:ID="yellow"><Interior ss:Color="#FFF3B0" ss:Pattern="Solid"/></Style>
    <Style ss:ID="red"><Interior ss:Color="#F8C4C4" ss:Pattern="Solid"/><Font ss:Bold="1"/></Style>
    <Style ss:ID="orange"><Interior ss:Color="#FCE0B3" ss:Pattern="Solid"/></Style>
    <Style ss:ID="green"><Interior ss:Color="#D6F2D6" ss:Pattern="Solid"/></Style>
    <Style ss:ID="bold"><Font ss:Bold="1"/></Style>
  `;

  function buildWorkbook(sheets) {
    return `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n<Styles>${STYLES}</Styles>\n${sheets.join('\n')}\n</Workbook>`;
  }

  function downloadXml(filename, xmlString) {
    const blob = new Blob(['﻿' + xmlString], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function oilStyle(level) {
    if (level === 'vencido') return 'red';
    if (level === '250') return 'orange';
    if (level === '500') return 'yellow';
    return undefined;
  }

  function fuelStyle(level) {
    if (level === 'red') return 'red';
    if (level === 'yellow') return 'yellow';
    return undefined;
  }

  function licenseStyle(level) {
    if (level === 'vencida' || level === 'urgent') return 'red';
    if (level === 'soon') return 'yellow';
    return undefined;
  }

  // Etiquetas de los avisos "al momento de" un viaje o una recarga
  // (distintas del estado actual de un conductor, ver stLbl más abajo).
  function oilAlertLabel(level) {
    return { ok: 'OK', '500': 'Aviso 500 km', '250': 'Aviso 250 km', vencido: 'VENCIDO' }[level] || '-';
  }
  function licenseAlertLabel(level) {
    return { ok: 'OK', soon: 'Por vencer', urgent: 'Urgente', vencida: 'VENCIDA' }[level || ''] || '-';
  }

  function csvEscape(value) {
    const s = value === undefined || value === null ? '' : String(value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvRow(cells) {
    return cells.map(csvEscape).join(',') + '\r\n';
  }

  // Exportación de respaldo para cuando no se puede ofrecer un .xls
  // (el visor de Artifacts solo permite descargar ciertas extensiones):
  // un único CSV con las mismas secciones, que Excel/Sheets abren igual.
  function buildCsv(data) {
    const Util = U();
    const Logic = window.App.Logic;
    const cfg = data.config;
    let out = '';

    const oilSt = Logic.oilStatus(cfg);
    const fuelSt = Logic.fuelStatus(cfg);
    const avgCons = Logic.avgConsumption(data.trips);
    const range = avgCons ? cfg.currentFuel * avgCons : null;
    out += csvRow(['RESUMEN DEL VEHÍCULO']);
    out += csvRow(['Vehículo', cfg.vehicleName || '(sin nombre)']);
    out += csvRow(['Placa', cfg.plate || '-']);
    out += csvRow(['Kilometraje actual', cfg.currentKm]);
    out += csvRow(['Próximo cambio de aceite (km)', cfg.nextOilChangeKm]);
    out += csvRow(['Km restantes para cambio de aceite', cfg.nextOilChangeKm - cfg.currentKm]);
    out += csvRow(['Intervalo de cambio de aceite (km)', cfg.oilIntervalKm]);
    out += csvRow(['Capacidad del tanque (L)', cfg.tankCapacity]);
    out += csvRow(['Combustible actual (L)', cfg.currentFuel]);
    out += csvRow(['% de tanque restante', Number((fuelSt.remainingFraction * 100).toFixed(1))]);
    out += csvRow(['Rendimiento promedio (km/L)', avgCons != null ? Number(avgCons.toFixed(2)) : '']);
    out += csvRow(['Autonomía estimada (km)', range != null ? Number(range.toFixed(0)) : '']);
    out += csvRow(['Fecha de exportación', Util.formatDateTime(new Date().toISOString())]);
    out += '\r\n';

    out += csvRow(['HISTORIAL DE VIAJES']);
    out += csvRow(['Fecha', 'Conductor', 'Km Inicial', 'Km Final', 'Km Recorridos', 'Combustible Inicial (L)',
      'Combustible Final (L)', 'Combustible Consumido (L)', 'Rendimiento (km/L)', 'Combustible Restante (L)',
      'Estado Aceite al Iniciar', 'Estado Licencia al Iniciar']);
    [...data.trips].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).forEach((t) => {
      out += csvRow([
        Util.formatDate(t.dateISO), t.driverName || '', t.startKm, t.endKm, t.distance,
        t.startFuel, t.endFuel, t.fuelConsumed,
        t.consumption != null ? Number(t.consumption.toFixed(2)) : '',
        t.fuelRemaining, oilAlertLabel(t.oilAlertAtStart), licenseAlertLabel(t.licenseAlertAtStart),
      ]);
    });
    out += '\r\n';

    out += csvRow(['RECARGAS DE COMBUSTIBLE']);
    out += csvRow(['Fecha', 'Conductor', 'Combustible Antes (L)', 'Litros Añadidos', 'Ajustado al Máximo',
      'Combustible Después (L)', 'Estado Aceite al Recargar', 'Estado Licencia al Recargar']);
    [...data.fuelRefills].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).forEach((r) => {
      out += csvRow([
        Util.formatDate(r.dateISO), r.driverName || '', r.fuelBefore, r.amountAdded,
        r.capped ? 'Sí' : 'No', r.fuelAfter, oilAlertLabel(r.oilAlertAtStart), licenseAlertLabel(r.licenseAlertAtStart),
      ]);
    });
    out += '\r\n';

    out += csvRow(['CONDUCTORES']);
    out += csvRow(['Nombre', 'N° Licencia', 'Fecha Vencimiento', 'Días Restantes', 'Estado']);
    data.drivers.forEach((d) => {
      const days = Util.daysUntil(d.licenseExpiry);
      const st = Logic.licenseStatus(d);
      const stLbl = { ok: 'Vigente', soon: 'Por vencer', urgent: 'Urgente', vencida: 'VENCIDA' }[st.level] || '-';
      out += csvRow([d.name, d.license || '', Util.formatDate(d.licenseExpiry), days == null ? '' : days, stLbl]);
    });
    out += '\r\n';

    out += csvRow(['CAMBIOS DE ACEITE']);
    out += csvRow(['Fecha', 'Kilometraje', 'Próximo Cambio Programado (km)', 'Nota']);
    [...data.oilChanges].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).forEach((o) => {
      out += csvRow([Util.formatDate(o.dateISO), o.km, o.km + cfg.oilIntervalKm, o.note || '']);
    });

    return out;
  }

  async function exportAll(data) {
    const Util = U();
    const Logic = window.App.Logic;
    const cfg = data.config;

    // --- Hoja: Historial de Viajes ---
    const tripsHeader = row([
      'Fecha', 'Conductor', 'Km Inicial', 'Km Final', 'Km Recorridos',
      'Combustible Inicial (L)', 'Combustible Final (L)', 'Combustible Consumido (L)',
      'Rendimiento (km/L)', 'Combustible Restante (L)', 'Estado Aceite al Iniciar', 'Estado Licencia al Iniciar',
    ].map((h) => cell(h, 'header')));
    const tripRows = [...data.trips].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).map((t) => {
      const oilLbl = oilAlertLabel(t.oilAlertAtStart);
      const licLbl = licenseAlertLabel(t.licenseAlertAtStart);
      return row([
        cell(Util.formatDate(t.dateISO)),
        cell(t.driverName || ''),
        cell(t.startKm),
        cell(t.endKm),
        cell(t.distance),
        cell(t.startFuel),
        cell(t.endFuel),
        cell(t.fuelConsumed),
        cell(t.consumption != null ? Number(t.consumption.toFixed(2)) : ''),
        cell(t.fuelRemaining, fuelStyle(Logic.fuelStatusFromLiters(t.fuelRemaining, cfg).level)),
        cell(oilLbl, oilStyle(t.oilAlertAtStart)),
        cell(licLbl, licenseStyle(t.licenseAlertAtStart)),
      ]);
    });
    const sheetTrips = worksheet('Historial de Viajes', [tripsHeader, ...tripRows],
      [90, 130, 80, 80, 90, 110, 100, 130, 110, 130, 140, 140]);

    // --- Hoja: Recargas de Combustible ---
    const refillsHeader = row([
      'Fecha', 'Conductor', 'Combustible Antes (L)', 'Litros Añadidos', 'Ajustado al Máximo',
      'Combustible Después (L)', 'Estado Aceite al Recargar', 'Estado Licencia al Recargar',
    ].map((h) => cell(h, 'header')));
    const refillRows = [...data.fuelRefills].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).map((r) => {
      const oilLbl = oilAlertLabel(r.oilAlertAtStart);
      const licLbl = licenseAlertLabel(r.licenseAlertAtStart);
      return row([
        cell(Util.formatDate(r.dateISO)),
        cell(r.driverName || ''),
        cell(r.fuelBefore),
        cell(r.amountAdded),
        cell(r.capped ? 'Sí' : 'No'),
        cell(r.fuelAfter),
        cell(oilLbl, oilStyle(r.oilAlertAtStart)),
        cell(licLbl, licenseStyle(r.licenseAlertAtStart)),
      ]);
    });
    const sheetRefills = worksheet('Recargas de Combustible', [refillsHeader, ...refillRows],
      [90, 130, 130, 110, 120, 140, 150, 150]);

    // --- Hoja: Conductores ---
    const drvHeader = row(['Nombre', 'N° Licencia', 'Fecha Vencimiento', 'Días Restantes', 'Estado'].map((h) => cell(h, 'header')));
    const drvRows = data.drivers.map((d) => {
      const days = Util.daysUntil(d.licenseExpiry);
      const st = Logic.licenseStatus(d);
      const stLbl = { ok: 'Vigente', soon: 'Por vencer', urgent: 'Urgente', vencida: 'VENCIDA' }[st.level] || '-';
      return row([
        cell(d.name),
        cell(d.license || ''),
        cell(Util.formatDate(d.licenseExpiry)),
        cell(days == null ? '' : days),
        cell(stLbl, licenseStyle(st.level)),
      ]);
    });
    const sheetDrivers = worksheet('Conductores', [drvHeader, ...drvRows], [180, 130, 130, 110, 110]);

    // --- Hoja: Cambios de Aceite ---
    const oilHeader = row(['Fecha', 'Kilometraje', 'Próximo Cambio Programado (km)', 'Nota'].map((h) => cell(h, 'header')));
    const oilRows = [...data.oilChanges].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1)).map((o) => row([
      cell(Util.formatDate(o.dateISO)),
      cell(o.km),
      cell(o.km + cfg.oilIntervalKm),
      cell(o.note || ''),
    ]));
    const sheetOil = worksheet('Cambios de Aceite', [oilHeader, ...oilRows], [90, 100, 200, 220]);

    // --- Hoja: Resumen del Vehículo ---
    const oilSt = Logic.oilStatus(cfg);
    const fuelSt = Logic.fuelStatus(cfg);
    const avgCons = Logic.avgConsumption(data.trips);
    const range = avgCons ? cfg.currentFuel * avgCons : null;
    const summaryRows = [
      row([cell('Vehículo', 'bold'), cell(cfg.vehicleName || '(sin nombre)')]),
      row([cell('Placa', 'bold'), cell(cfg.plate || '-')]),
      row([cell('Kilometraje actual', 'bold'), cell(cfg.currentKm)]),
      row([cell('Próximo cambio de aceite (km)', 'bold'), cell(cfg.nextOilChangeKm)]),
      row([cell('Km restantes para cambio de aceite', 'bold'), cell(cfg.nextOilChangeKm - cfg.currentKm, oilStyle(oilSt.level))]),
      row([cell('Intervalo de cambio de aceite (km)', 'bold'), cell(cfg.oilIntervalKm)]),
      row([cell('Capacidad del tanque (L)', 'bold'), cell(cfg.tankCapacity)]),
      row([cell('Combustible actual (L)', 'bold'), cell(cfg.currentFuel, fuelStyle(fuelSt.level))]),
      row([cell('% de tanque restante', 'bold'), cell(Number((fuelSt.remainingFraction * 100).toFixed(1)))]),
      row([cell('Rendimiento promedio (km/L)', 'bold'), cell(avgCons != null ? Number(avgCons.toFixed(2)) : '')]),
      row([cell('Autonomía estimada (km)', 'bold'), cell(range != null ? Number(range.toFixed(0)) : '')]),
      row([cell('Fecha de exportación', 'bold'), cell(Util.formatDateTime(new Date().toISOString()))]),
    ];
    const sheetSummary = worksheet('Resumen del Vehículo', summaryRows, [260, 220]);

    const xml = buildWorkbook([sheetSummary, sheetTrips, sheetRefills, sheetDrivers, sheetOil]);
    const xlsFname = `control_kilometraje_${Util.todayISO()}.xls`;

    // Dentro de un Artifact publicado, la descarga directa por enlace no
    // funciona: hay que ofrecerla a través de la capacidad "downloads" del
    // visor, que solo admite ciertas extensiones (.xls no está permitida),
    // así que ahí se exporta como .csv (se abre igual en Excel/Sheets).
    const downloads = (window.claude && typeof window.claude.use === 'function')
      ? await window.claude.use('downloads')
      : null;

    if (downloads) {
      const csv = buildCsv(data);
      const csvFname = `control_kilometraje_${Util.todayISO()}.csv`;
      try {
        await downloads.save({ filename: csvFname, data: csv });
        return { ok: true, format: 'csv' };
      } catch (err) {
        const code = err && err.code;
        if (code === 'declined') return { ok: false, code };
        return { ok: false, code: code || 'error', message: (err && err.message) || 'No se pudo descargar.' };
      }
    }

    downloadXml(xlsFname, xml);
    return { ok: true, format: 'xls' };
  }

  window.App = window.App || {};
  window.App.Export = { exportAll };
})();
