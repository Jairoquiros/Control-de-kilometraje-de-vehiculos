/* app.js — controlador principal de la interfaz */
(function () {
  const Util = window.App.Util;
  const Storage = window.App.Storage;
  const Logic = window.App.Logic;
  const Export = window.App.Export;

  let DATA = Storage.defaultData(); // se reemplaza por los datos reales al arrancar (ver boot())
  let isAdmin = sessionStorage.getItem('ckv_admin_session') === '1';
  let view = 'dashboard';
  let modal = null;          // { type, ...params }
  let wizard = null;         // estado temporal del asistente de primera vez
  let oilDangerSeenThisSession = false;
  let tripFeedback = null;   // resultado del último viaje guardado, para mostrarlo

  // Guarda los cambios. Si la app corre en modo compartido (mismo link
  // abierto desde varios dispositivos) y otro dispositivo guardó primero,
  // trae la versión más reciente y avisa para que se repita el cambio.
  async function save() {
    const result = await Storage.save(DATA);
    if (result.ok) return true;
    if (result.conflict) {
      Object.assign(DATA, result.latest);
      alert('Otro dispositivo guardó cambios justo antes que tú. Se cargó la información más reciente — repite el cambio que acabas de hacer.');
      return false;
    }
    if (result.readOnly) {
      alert('No se pudo guardar: esta vista no tiene permiso de escritura sobre los datos compartidos.');
      return false;
    }
    alert('No se pudo guardar el cambio (' + (result.message || 'sin conexión') + '). Verifica tu conexión e intenta de nuevo.');
    return false;
  }
  function esc(s) { return Util.escapeHtml(s); }
  function fv(id) { const e = document.getElementById(id); return e ? e.value : ''; }
  function fnum(id) { const v = parseFloat(fv(id)); return isNaN(v) ? 0 : v; }

  // ---------------------------------------------------------------------
  // Badges / helpers de presentación
  // ---------------------------------------------------------------------
  function oilBadgeClass(level) {
    return { ok: 'badge-green', '500': 'badge-yellow', '250': 'badge-orange', vencido: 'badge-red' }[level] || 'badge-green';
  }
  function fuelBadgeClass(level) {
    return { ok: 'badge-green', yellow: 'badge-yellow', red: 'badge-red' }[level] || 'badge-green';
  }
  function licenseBadgeClass(level) {
    return { ok: 'badge-green', soon: 'badge-yellow', urgent: 'badge-orange', vencida: 'badge-red' }[level] || 'badge-green';
  }
  function licenseLabel(level) {
    return { ok: 'Vigente', soon: 'Por vencer', urgent: 'Urgente', vencida: 'VENCIDA' }[level] || 'Vigente';
  }

  // ---------------------------------------------------------------------
  // Render raíz
  // ---------------------------------------------------------------------
  function render() {
    const root = document.getElementById('app-root');
    root.innerHTML = renderHeader() + '<main class="container">' + renderView() + '</main>';
    document.getElementById('modal-root').innerHTML = renderModal();
  }

  function renderHeader() {
    const cfg = DATA.config;
    const navBtn = (v, label) => `<button class="nav-btn ${view === v ? 'active' : ''}" onclick="App.Actions.goto('${v}')">${label}</button>`;
    return `
      <header class="app-header">
        <div class="app-header-top">
          <div class="brand">🚗 <span>Control de Kilometraje</span>${cfg.vehicleName ? `<span class="brand-sub">${esc(cfg.vehicleName)}</span>` : ''}</div>
          <div class="header-actions">
            <span class="icon-btn" style="cursor:default" title="${Storage.isShared() ? 'Los datos se guardan en un solo lugar: se ven igual desde cualquier dispositivo que abra este link.' : 'Los datos se guardan solo en este navegador/dispositivo.'}">${Storage.isShared() ? '🌐 Compartido' : '💾 Solo este dispositivo'}</span>
            <button class="icon-btn" title="Guía de uso" onclick="App.Actions.openHelp()">❓ Ayuda</button>
            ${isAdmin
              ? `<button class="icon-btn admin-on" title="Cerrar sesión de administrador" onclick="App.Actions.logoutAdmin()">👤 Administrador · Cerrar sesión</button>`
              : `<button class="icon-btn" title="Acceso administrador" onclick="App.Actions.openAdminLogin()">🔒 Acceso admin</button>`}
          </div>
        </div>
        <nav class="app-nav">
          ${navBtn('dashboard', '🏠 Inicio')}
          ${navBtn('viaje', '🧭 Nuevo Viaje')}
          ${navBtn('conductores', '🧑‍✈️ Conductores')}
          ${navBtn('historial', '📋 Historial')}
          ${isAdmin ? navBtn('config', '⚙️ Configuración') : ''}
        </nav>
      </header>
    `;
  }

  function renderView() {
    if (!DATA.config.firstRunDone) return '<div class="card"><p>Preparando el asistente de configuración…</p></div>';
    switch (view) {
      case 'viaje': return viewNuevoViaje();
      case 'conductores': return viewConductores();
      case 'historial': return viewHistorial();
      case 'config': return isAdmin ? viewConfiguracion() : viewNeedsAdmin('la Configuración');
      default: return viewDashboard();
    }
  }

  function viewNeedsAdmin(label) {
    return `<div class="card center-card">
      <h2>Acceso restringido</h2>
      <p>Solo el administrador puede acceder a ${label}.</p>
      <button class="btn btn-primary" onclick="App.Actions.openAdminLogin()">🔒 Iniciar sesión como administrador</button>
    </div>`;
  }

  // ---------------------------------------------------------------------
  // DASHBOARD
  // ---------------------------------------------------------------------
  function viewDashboard() {
    const cfg = DATA.config;
    const oil = Logic.oilStatus(cfg);
    const fuel = Logic.fuelStatus(cfg);
    const range = Logic.rangeEstimate(cfg, DATA.trips);
    const soonDrivers = DATA.drivers
      .map((d) => ({ d, st: Logic.licenseStatus(d) }))
      .filter((x) => x.st.level !== 'ok')
      .sort((a, b) => (a.st.days ?? 9999) - (b.st.days ?? 9999));

    return `
      <div class="grid">
        <div class="card">
          <h2>📟 Kilometraje actual</h2>
          <p class="big-number">${Util.fmtNum(cfg.currentKm, 0)} km</p>
          <button class="btn btn-primary" onclick="App.Actions.goto('viaje')">Registrar nuevo viaje</button>
        </div>

        <div class="card">
          <h2>🛢️ Estado del aceite</h2>
          <div class="banner ${oilBadgeClass(oil.level)}">${Logic.oilMessage(oil)}</div>
          <p class="muted">Próximo cambio programado en el km ${Util.fmtNum(cfg.nextOilChangeKm, 0)} (cada ${Util.fmtNum(cfg.oilIntervalKm, 0)} km).</p>
        </div>

        <div class="card">
          <h2>⛽ Combustible</h2>
          <div class="fuel-bar-outer">
            <div class="fuel-bar-inner ${fuelBadgeClass(fuel.level)}" style="width:${(fuel.remainingFraction * 100).toFixed(0)}%"></div>
          </div>
          <p>${Util.fmtNum(cfg.currentFuel, 1)} L de ${Util.fmtNum(cfg.tankCapacity, 0)} L (${(fuel.remainingFraction * 100).toFixed(0)}% restante)</p>
          <p class="muted">${range != null ? `Autonomía estimada: <strong>${Util.fmtNum(range, 0)} km</strong> con el combustible restante.` : 'Registra al menos un viaje para estimar la autonomía disponible.'}</p>
          <button class="btn btn-secondary" onclick="App.Actions.openRefuelModal()">⛽ Recargar tanque</button>
        </div>

        <div class="card">
          <h2>🧑‍✈️ Conductores</h2>
          <p>${DATA.drivers.length} conductor(es) autorizado(s) registrado(s).</p>
          ${soonDrivers.length === 0
            ? '<p class="muted">No hay licencias próximas a vencer.</p>'
            : `<ul class="alert-list">${soonDrivers.map((x) => `<li class="${licenseBadgeClass(x.st.level)}">${esc(x.d.name)} — ${Logic.licenseMessage(x.d)}</li>`).join('')}</ul>`}
          <button class="btn btn-secondary" onclick="App.Actions.goto('conductores')">Ver conductores</button>
        </div>

        ${isAdmin ? `
        <div class="card">
          <h2>📤 Exportar</h2>
          <p class="muted">Descarga toda la base de datos (viajes, conductores, aceite) en un archivo Excel.</p>
          <button class="btn btn-secondary" onclick="App.Actions.exportExcel()">Exportar a Excel</button>
        </div>` : ''}
      </div>
    `;
  }

  // ---------------------------------------------------------------------
  // NUEVO VIAJE
  // ---------------------------------------------------------------------
  function viewNuevoViaje() {
    const cfg = DATA.config;
    const oil = Logic.oilStatus(cfg);
    const fuel = Logic.fuelStatus(cfg);
    const range = Logic.rangeEstimate(cfg, DATA.trips);

    if (oil.level === 'vencido' && !oilDangerSeenThisSession) {
      modal = { type: 'oilDanger' };
      oilDangerSeenThisSession = true;
    }

    if (DATA.drivers.length === 0) {
      return `<div class="card center-card">
        <h2>🧭 Nuevo viaje</h2>
        <p>Todavía no hay conductores autorizados registrados.</p>
        ${isAdmin
          ? `<button class="btn btn-primary" onclick="App.Actions.goto('conductores')">Agregar conductor</button>`
          : `<p class="muted">Pide al administrador que registre a los conductores autorizados en la sección Conductores.</p>`}
      </div>`;
    }

    const driverOptions = DATA.drivers.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');

    return `
      <div class="card">
        <h2>🧭 Antes de iniciar el viaje</h2>
        <div class="banner ${oilBadgeClass(oil.level)}">${Logic.oilMessage(oil)}</div>
        <div class="fuel-bar-outer">
          <div class="fuel-bar-inner ${fuelBadgeClass(fuel.level)}" style="width:${(fuel.remainingFraction * 100).toFixed(0)}%"></div>
        </div>
        <p>Combustible disponible: <strong>${Util.fmtNum(cfg.currentFuel, 1)} L</strong> ${range != null ? `— puedes recorrer aproximadamente <strong>${Util.fmtNum(range, 0)} km</strong> más.` : '(aún no hay suficientes viajes para estimar la autonomía).'}</p>
        <button class="btn btn-secondary" onclick="App.Actions.openRefuelModal()">⛽ Recargar tanque</button>
      </div>

      ${tripFeedback ? renderTripFeedback() : ''}

      <div class="card">
        <h2>📝 Registrar viaje</h2>
        <form onsubmit="return App.Actions.submitTripForm(event)">
          <label>1. Nombre del conductor
            <select id="f-driver" required onchange="App.Actions.onDriverChange()">
              <option value="">-- Selecciona --</option>
              ${driverOptions}
            </select>
          </label>
          <div id="driver-license-alert"></div>

          <label>2. Kilometraje inicial (km)
            <input type="number" id="f-startkm" step="0.1" value="${cfg.currentKm}" readonly>
          </label>
          <label>3. Kilometraje final (km)
            <input type="number" id="f-endkm" step="0.1" min="${cfg.currentKm}" required placeholder="Ej: ${cfg.currentKm + 10}">
          </label>
          <label>4. Combustible inicial (L)
            <input type="number" id="f-startfuel" step="0.1" value="${cfg.currentFuel}" readonly>
          </label>
          <label>5. Combustible final (L)
            <input type="number" id="f-endfuel" step="0.1" min="0" required placeholder="Ej: ${Math.max(0, cfg.currentFuel - 5)}">
          </label>
          <p class="muted">Si llenaste el tanque durante o al terminar el viaje, ingresa el combustible que quedó después de recargar (puede ser mayor al inicial).</p>
          <button type="submit" class="btn btn-primary">Guardar viaje</button>
        </form>
      </div>
    `;
  }

  function renderTripFeedback() {
    const t = tripFeedback;
    return `<div class="card">
      <h2>✅ Viaje guardado</h2>
      <ul class="result-list">
        <li>6. Kilometraje recorrido: <strong>${Util.fmtNum(t.distance, 1)} km</strong></li>
        ${t.refueled
          ? `<li>7. ⛽ Se recargó combustible: <strong>+${Util.fmtNum(t.fuelAdded, 1)} L</strong></li>`
          : `<li>7. Combustible consumido: <strong>${Util.fmtNum(t.fuelConsumed, 1)} L</strong> (${Util.fmtNum(t.consumption, 2)} km/L)</li>`}
        <li>8. Combustible restante: <strong>${Util.fmtNum(t.fuelRemaining, 1)} L</strong></li>
        ${t.capacityUpdated
          ? `<li>ℹ️ El combustible final superó la capacidad del tanque registrada, así que se actualizó la capacidad del tanque a <strong>${Util.fmtNum(t.fuelRemaining, 1)} L</strong>.</li>`
          : ''}
      </ul>
    </div>`;
  }

  // ---------------------------------------------------------------------
  // CONDUCTORES
  // ---------------------------------------------------------------------
  function viewConductores() {
    const rows = DATA.drivers.map((d) => {
      const st = Logic.licenseStatus(d);
      return `<tr>
        <td>${esc(d.name)}</td>
        <td>${esc(d.license || '-')}</td>
        <td>${Util.formatDate(d.licenseExpiry)}</td>
        <td><span class="badge ${licenseBadgeClass(st.level)}">${licenseLabel(st.level)}${st.days != null ? ` (${st.days} d)` : ''}</span></td>
        ${isAdmin ? `<td class="row-actions">
          <button class="btn-mini" onclick="App.Actions.editDriverPrompt('${d.id}')">✏️</button>
          <button class="btn-mini btn-danger" onclick="App.Actions.deleteDriver('${d.id}')">🗑️</button>
        </td>` : ''}
      </tr>`;
    }).join('');

    return `
      <div class="card">
        <h2>🧑‍✈️ Conductores autorizados</h2>
        ${DATA.drivers.length === 0 ? '<p class="muted">Aún no hay conductores registrados.</p>' : `
        <div class="table-wrap"><table>
          <thead><tr><th>Nombre</th><th>N° Licencia</th><th>Vencimiento</th><th>Estado</th>${isAdmin ? '<th></th>' : ''}</tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`}
      </div>
      ${isAdmin ? `
      <div class="card">
        <h2>${wizard && wizard.editingDriverId ? '✏️ Editar conductor' : '➕ Agregar conductor'}</h2>
        <form onsubmit="return App.Actions.submitDriverForm(event)">
          <label>Nombre completo
            <input type="text" id="d-name" required value="${esc(driverBeingEdited()?.name || '')}">
          </label>
          <label>N° de licencia
            <input type="text" id="d-license" required value="${esc(driverBeingEdited()?.license || '')}">
          </label>
          <label>Fecha de vencimiento de la licencia
            <input type="date" id="d-expiry" required value="${driverBeingEdited()?.licenseExpiry || ''}">
          </label>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${driverBeingEdited() ? 'Guardar cambios' : 'Agregar conductor'}</button>
            ${driverBeingEdited() ? `<button type="button" class="btn btn-secondary" onclick="App.Actions.cancelEditDriver()">Cancelar</button>` : ''}
          </div>
        </form>
      </div>` : viewNeedsAdmin('la administración de conductores')}
    `;
  }

  let editingDriverId = null;
  function driverBeingEdited() {
    return editingDriverId ? DATA.drivers.find((d) => d.id === editingDriverId) : null;
  }

  // ---------------------------------------------------------------------
  // HISTORIAL
  // ---------------------------------------------------------------------
  function viewHistorial() {
    const trips = [...DATA.trips].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1));
    const rows = trips.map((t) => {
      const fuelLevel = Logic.fuelStatusFromLiters(t.fuelRemaining, DATA.config).level;
      return `<tr>
        <td>${Util.formatDate(t.dateISO)}</td>
        <td>${esc(t.driverName)}</td>
        <td>${Util.fmtNum(t.startKm, 0)}</td>
        <td>${Util.fmtNum(t.endKm, 0)}</td>
        <td>${Util.fmtNum(t.distance, 1)}</td>
        <td>${Util.fmtNum(t.fuelConsumed, 1)} L</td>
        <td class="${fuelBadgeClass(fuelLevel)}">${Util.fmtNum(t.fuelRemaining, 1)} L</td>
        <td><span class="badge ${oilBadgeClass(t.oilAlertAtStart)}">${t.oilAlertAtStart === 'vencido' ? 'VENCIDO' : t.oilAlertAtStart === 'ok' ? 'OK' : 'Aviso'}</span></td>
        ${isAdmin ? `<td><button class="btn-mini btn-danger" onclick="App.Actions.deleteTrip('${t.id}')">🗑️</button></td>` : ''}
      </tr>`;
    }).join('');

    const refills = [...DATA.fuelRefills].sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1));
    const refillRows = refills.map((r) => {
      const licLevel = r.licenseAlertAtStart;
      return `<tr>
        <td>${Util.formatDate(r.dateISO)}</td>
        <td>${r.driverName ? esc(r.driverName) : '<span class="muted">-</span>'}</td>
        <td>${Util.fmtNum(r.fuelBefore, 1)} L</td>
        <td>+${Util.fmtNum(r.amountAdded, 1)} L${r.capped ? ' <span class="muted">(ajustado al máximo)</span>' : ''}</td>
        <td>${Util.fmtNum(r.fuelAfter, 1)} L</td>
        <td><span class="badge ${oilBadgeClass(r.oilAlertAtStart)}">${r.oilAlertAtStart === 'vencido' ? 'VENCIDO' : r.oilAlertAtStart === 'ok' ? 'OK' : 'Aviso'}</span></td>
        <td>${licLevel ? `<span class="badge ${licenseBadgeClass(licLevel)}">${licenseLabel(licLevel)}</span>` : '<span class="muted">-</span>'}</td>
        ${isAdmin ? `<td><button class="btn-mini btn-danger" onclick="App.Actions.deleteFuelRefill('${r.id}')">🗑️</button></td>` : ''}
      </tr>`;
    }).join('');

    return `
      <div class="card">
        <div class="card-title-row">
          <h2>📋 Historial de viajes</h2>
          ${isAdmin ? `<button class="btn btn-secondary" onclick="App.Actions.exportExcel()">📤 Exportar a Excel</button>` : ''}
        </div>
        ${trips.length === 0 ? '<p class="muted">Aún no hay viajes registrados.</p>' : `
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Conductor</th><th>Km ini.</th><th>Km fin.</th><th>Recorrido</th><th>Consumido</th><th>Restante</th><th>Aceite</th>${isAdmin ? '<th></th>' : ''}</tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`}
      </div>

      <div class="card">
        <h2>⛽ Historial de recargas de combustible</h2>
        ${refills.length === 0 ? '<p class="muted">Aún no hay recargas registradas.</p>' : `
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Conductor</th><th>Antes</th><th>Añadido</th><th>Después</th><th>Aviso aceite</th><th>Aviso licencia</th>${isAdmin ? '<th></th>' : ''}</tr></thead>
          <tbody>${refillRows}</tbody>
        </table></div>`}
      </div>
    `;
  }

  // ---------------------------------------------------------------------
  // CONFIGURACIÓN (solo administrador)
  // ---------------------------------------------------------------------
  function viewConfiguracion() {
    const cfg = DATA.config;
    return `
      <div class="card">
        <h2>⚙️ Datos del vehículo</h2>
        <form onsubmit="return App.Actions.saveConfig(event)">
          <label>Nombre del vehículo <input type="text" id="c-name" value="${esc(cfg.vehicleName)}"></label>
          <label>Placa <input type="text" id="c-plate" value="${esc(cfg.plate)}"></label>
          <label>Kilometraje actual <input type="number" step="0.1" id="c-km" value="${cfg.currentKm}" required></label>
          <label>Combustible actual (L) <input type="number" step="0.1" id="c-fuel" value="${cfg.currentFuel}" required></label>
          <label>Capacidad del tanque (L) <input type="number" step="0.1" id="c-tank" value="${cfg.tankCapacity}" required></label>
          <label>Intervalo entre cambios de aceite (km) <input type="number" step="1" id="c-interval" value="${cfg.oilIntervalKm}" required></label>
          <label>Próximo cambio de aceite en el km <input type="number" step="1" id="c-nextoil" value="${cfg.nextOilChangeKm}" required></label>
          <label>% de tanque consumido para aviso amarillo <input type="number" step="1" id="c-yellow" value="${Math.round(cfg.fuelYellowPct * 100)}" required></label>
          <label>% de tanque consumido para aviso rojo <input type="number" step="1" id="c-red" value="${Math.round(cfg.fuelRedPct * 100)}" required></label>
          <button type="submit" class="btn btn-primary">Guardar cambios</button>
        </form>
      </div>

      <div class="card">
        <h2>🛢️ Registrar cambio de aceite realizado</h2>
        <p class="muted">Esto actualiza automáticamente el próximo cambio (kilometraje actual + intervalo).</p>
        <form onsubmit="return App.Actions.registerOilChange(event)">
          <label>Kilometraje del cambio <input type="number" step="0.1" id="o-km" value="${cfg.currentKm}" required></label>
          <label>Nota (opcional) <input type="text" id="o-note" placeholder="Ej: taller, tipo de aceite..."></label>
          <button type="submit" class="btn btn-primary">Registrar cambio de aceite</button>
        </form>
      </div>

      <div class="card">
        <h2>🔒 Cambiar contraseña de administrador</h2>
        <form onsubmit="return App.Actions.changeAdminPassword(event)">
          <label>Nueva contraseña <input type="password" id="p-new" required minlength="4"></label>
          <label>Confirmar contraseña <input type="password" id="p-confirm" required minlength="4"></label>
          <button type="submit" class="btn btn-secondary">Actualizar contraseña</button>
        </form>
      </div>
    `;
  }

  // ---------------------------------------------------------------------
  // MODALES
  // ---------------------------------------------------------------------
  function renderModal() {
    if (!DATA.config.firstRunDone) { if (!wizard) wizard = { step: 0, driverDraft: [] }; return modalWizard(); }
    if (!modal) return '';
    if (modal.type === 'help') return modalHelp();
    if (modal.type === 'adminLogin') return modalAdminLogin();
    if (modal.type === 'oilDanger') return modalOilDanger();
    if (modal.type === 'refuel') return modalRefuel();
    return '';
  }

  function modalShell(title, bodyHtml, opts) {
    opts = opts || {};
    return `<div class="modal-backdrop" ${opts.closable === false ? '' : 'onclick="App.Actions.closeModalIfBackdrop(event)"'}>
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h2>${title}</h2>
          ${opts.closable === false ? '' : '<button class="icon-btn" onclick="App.Actions.closeModal()">✕</button>'}
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>`;
  }

  function modalHelp() {
    const body = `
      <p>Bienvenido(a) a <strong>Control de Kilometraje</strong>. Guía rápida:</p>
      <ul class="help-list">
        <li>🏠 <strong>Inicio:</strong> resumen del kilometraje, estado del aceite, combustible y licencias de conductores.</li>
        <li>🧭 <strong>Nuevo Viaje:</strong> antes de manejar, revisa el aviso de aceite y cuántos km puedes recorrer con el combustible restante. Luego registra conductor, kilometraje inicial/final y combustible inicial/final.</li>
        <li>🛢️ <strong>Aceite:</strong> verde = todo bien; amarillo = faltan 500 km; naranja = faltan 250 km; rojo = <strong>"Su motor corre peligro"</strong>, el cambio está vencido.</li>
        <li>⛽ <strong>Combustible:</strong> la barra se pone <strong>amarilla</strong> al consumirse ${Math.round(DATA.config.fuelYellowPct * 100)}% del tanque, y <strong>roja</strong> al consumirse ${Math.round(DATA.config.fuelRedPct * 100)}%.</li>
        <li>🧑‍✈️ <strong>Conductores:</strong> lista de conductores autorizados con su licencia. Se avisa cuando la licencia está por vencer o ya venció.</li>
        <li>📋 <strong>Historial:</strong> todos los viajes registrados, con colores según el estado del combustible y el aceite en ese momento.</li>
        <li>🔒 <strong>Administrador:</strong> solo con la contraseña de administrador se pueden agregar/editar conductores, cambiar la configuración del vehículo y exportar a Excel.</li>
        <li>📤 <strong>Exportar a Excel:</strong> descarga toda la base de datos para dar seguimiento fuera de la app.</li>
      </ul>
      <p class="muted">Puedes volver a ver esta guía cuando quieras con el botón "❓ Ayuda" en la parte superior.</p>
      <button class="btn btn-primary" onclick="App.Actions.closeModal()">Entendido</button>
    `;
    return modalShell('❓ Guía de uso', body);
  }

  function modalAdminLogin() {
    const body = `
      <form onsubmit="return App.Actions.submitAdminLogin(event)">
        <label>Contraseña de administrador <input type="password" id="admin-pass" required autofocus></label>
        <div id="admin-login-error" class="error-text"></div>
        <button type="submit" class="btn btn-primary">Ingresar</button>
      </form>
    `;
    return modalShell('🔒 Acceso administrador', body);
  }

  function modalOilDanger() {
    const oil = Logic.oilStatus(DATA.config);
    const body = `
      <div class="banner badge-red big-banner">⚠️ SU MOTOR CORRE PELIGRO</div>
      <p>El cambio de aceite está vencido por <strong>${Math.abs(oil.remaining)} km</strong>. Se recomienda NO iniciar el viaje hasta realizar el cambio de aceite.</p>
      <div class="form-actions">
        ${isAdmin ? `<button class="btn btn-primary" onclick="App.Actions.goto('config'); App.Actions.closeModal();">Registrar cambio de aceite</button>` : ''}
        <button class="btn btn-secondary" onclick="App.Actions.closeModal()">Entiendo el riesgo, continuar de todas formas</button>
      </div>
    `;
    return modalShell('Alerta crítica', body, { closable: false });
  }

  function modalRefuel() {
    const cfg = DATA.config;
    const oil = Logic.oilStatus(cfg);
    const driverOptions = DATA.drivers.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    const body = `
      <p>Combustible actual: <strong>${Util.fmtNum(cfg.currentFuel, 1)} L</strong> de ${Util.fmtNum(cfg.tankCapacity, 0)} L.</p>
      <div class="banner ${oilBadgeClass(oil.level)}">${Logic.oilMessage(oil)}</div>
      <form onsubmit="return App.Actions.submitRefuel(event)">
        ${DATA.drivers.length > 0 ? `
        <label>Conductor (opcional)
          <select id="r-driver" onchange="App.Actions.onRefuelDriverChange()">
            <option value="">-- Sin especificar --</option>
            ${driverOptions}
          </select>
        </label>
        <div id="refuel-license-alert"></div>` : ''}
        <label>Litros añadidos
          <input type="number" id="r-amount" step="0.1" min="0.1" required placeholder="Ej: 20" autofocus>
        </label>
        <p class="muted">Se suman al combustible actual sin superar la capacidad del tanque (${Util.fmtNum(cfg.tankCapacity, 0)} L); si sobra, se ajusta al máximo. La recarga queda guardada en el Historial.</p>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Confirmar recarga</button>
          <button type="button" class="btn btn-secondary" onclick="App.Actions.closeModal()">Cancelar</button>
        </div>
      </form>
    `;
    return modalShell('⛽ Recargar combustible', body);
  }

  function modalWizard() {
    const step = wizard.step;
    let title = '';
    let body = '';

    if (step === 0) {
      title = '👋 Bienvenido(a)';
      body = `
        <p>Esta app te ayuda a controlar el kilometraje, el consumo de combustible y el mantenimiento (cambio de aceite) de tu vehículo, y a llevar el registro de los conductores autorizados.</p>
        <p>Vamos a configurar la app en unos pasos rápidos. Solo se hace una vez.</p>
        <button class="btn btn-primary" onclick="App.Actions.wizardGoto(1)">Comenzar configuración</button>
      `;
    } else if (step === 1) {
      title = '🔒 Contraseña de administrador';
      body = `
        <p>Esta contraseña protegerá la configuración, los conductores y la exportación a Excel. Solo la persona encargada debe conocerla.</p>
        <form onsubmit="return App.Actions.wizardSetPassword(event)">
          <label>Contraseña <input type="password" id="w-pass" required minlength="4" autofocus></label>
          <label>Confirmar contraseña <input type="password" id="w-pass2" required minlength="4"></label>
          <div id="wizard-pass-error" class="error-text"></div>
          <button type="submit" class="btn btn-primary">Continuar</button>
        </form>
      `;
    } else if (step === 2) {
      title = '🚗 Datos generales del vehículo';
      body = `
        <form onsubmit="return App.Actions.wizardSaveVehicle(event)">
          <label>Nombre del vehículo (opcional) <input type="text" id="w-name"></label>
          <label>Placa (opcional) <input type="text" id="w-plate"></label>
          <label>Kilometraje inicial (km) <input type="number" step="0.1" id="w-km" required oninput="App.Actions.wizardSuggestNextOil()"></label>
          <label>¿Cada cuántos km se cambia el aceite? <input type="number" step="1" id="w-interval" value="5000" required oninput="App.Actions.wizardSuggestNextOil()"></label>
          <label>Próximo cambio de aceite en el km <input type="number" step="1" id="w-nextoil" required></label>
          <label>Capacidad del tanque (L) <input type="number" step="0.1" id="w-tank" value="40" required></label>
          <label>Combustible actual (L) <input type="number" step="0.1" id="w-fuel" required></label>
          <button type="submit" class="btn btn-primary">Continuar</button>
        </form>
      `;
    } else if (step === 3) {
      title = '🧑‍✈️ Conductores autorizados (opcional)';
      const list = wizard.driverDraft.map((d, i) => `<li>${esc(d.name)} — vence ${Util.formatDate(d.licenseExpiry)} <button type="button" class="btn-mini btn-danger" onclick="App.Actions.wizardRemoveDriver(${i})">🗑️</button></li>`).join('');
      body = `
        <p>Puedes agregar conductores ahora o hacerlo después desde la sección Conductores.</p>
        ${wizard.driverDraft.length ? `<ul class="help-list">${list}</ul>` : ''}
        <form onsubmit="return App.Actions.wizardAddDriver(event)">
          <label>Nombre <input type="text" id="w-d-name"></label>
          <label>N° de licencia <input type="text" id="w-d-license"></label>
          <label>Vencimiento de licencia <input type="date" id="w-d-expiry"></label>
          <button type="submit" class="btn btn-secondary">Agregar conductor</button>
        </form>
        <div class="form-actions">
          <button class="btn btn-primary" onclick="App.Actions.wizardGoto(4)">Continuar</button>
        </div>
      `;
    } else if (step === 4) {
      title = '🎉 ¡Todo listo!';
      body = `
        <p>La app ya está configurada. Recuerda:</p>
        <ul class="help-list">
          <li>Solo el administrador puede modificar conductores, la configuración y exportar a Excel.</li>
          <li>Puedes volver a abrir esta guía cuando quieras con el botón "❓ Ayuda".</li>
        </ul>
        <button class="btn btn-primary" onclick="App.Actions.wizardFinish()">Empezar a usar la app</button>
      `;
    }

    return modalShell(title, body, { closable: false });
  }

  // ---------------------------------------------------------------------
  // ACCIONES
  // ---------------------------------------------------------------------
  const Actions = {
    goto(v) { view = v; tripFeedback = null; editingDriverId = null; render(); },

    openHelp() { modal = { type: 'help' }; render(); },
    closeModal() { modal = null; render(); },
    closeModalIfBackdrop(ev) { if (ev.target === ev.currentTarget) { modal = null; render(); } },

    openRefuelModal() { modal = { type: 'refuel' }; render(); },
    onRefuelDriverChange() {
      const id = fv('r-driver');
      const box = document.getElementById('refuel-license-alert');
      if (!box) return;
      const d = DATA.drivers.find((x) => x.id === id);
      if (!d) { box.innerHTML = ''; return; }
      const st = Logic.licenseStatus(d);
      box.innerHTML = `<div class="banner ${licenseBadgeClass(st.level)}">${Logic.licenseMessage(d)}</div>`;
    },
    async submitRefuel(ev) {
      ev.preventDefault();
      const cfg = DATA.config;
      const amount = fnum('r-amount');
      if (!(amount > 0)) { alert('Ingresa una cantidad de litros mayor a 0.'); return false; }

      const driverId = fv('r-driver');
      const driver = DATA.drivers.find((d) => d.id === driverId) || null;
      const oilAtStart = Logic.oilStatus(cfg).level;
      const licenseAtStart = driver ? Logic.licenseStatus(driver).level : null;

      const before = cfg.currentFuel;
      const capped = before + amount > cfg.tankCapacity;
      cfg.currentFuel = Math.min(before + amount, cfg.tankCapacity);
      const added = Number((cfg.currentFuel - before).toFixed(2));

      DATA.fuelRefills.push({
        id: Util.uid(), dateISO: Util.todayISO(), driverId: driver ? driver.id : null, driverName: driver ? driver.name : '',
        amountRequested: amount, amountAdded: added, fuelBefore: before, fuelAfter: cfg.currentFuel, capped,
        oilAlertAtStart: oilAtStart, licenseAlertAtStart: licenseAtStart,
      });
      const ok = await save();
      modal = null;
      render();
      if (ok) {
        alert(capped
          ? `Se agregaron ${Util.fmtNum(added, 1)} L (el resto no cabía en el tanque). Combustible actual: ${Util.fmtNum(cfg.currentFuel, 1)} L de ${Util.fmtNum(cfg.tankCapacity, 0)} L.`
          : `Se agregaron ${Util.fmtNum(added, 1)} L. Combustible actual: ${Util.fmtNum(cfg.currentFuel, 1)} L de ${Util.fmtNum(cfg.tankCapacity, 0)} L.`);
      }
      return false;
    },

    openAdminLogin() { modal = { type: 'adminLogin' }; render(); },
    async submitAdminLogin(ev) {
      ev.preventDefault();
      const pass = fv('admin-pass');
      const hash = await Util.hashPassword(pass, DATA.config.adminSalt);
      if (hash === DATA.config.adminHash) {
        isAdmin = true;
        sessionStorage.setItem('ckv_admin_session', '1');
        modal = null;
        render();
      } else {
        const err = document.getElementById('admin-login-error');
        if (err) err.textContent = 'Contraseña incorrecta.';
      }
      return false;
    },
    logoutAdmin() { isAdmin = false; sessionStorage.removeItem('ckv_admin_session'); view = 'dashboard'; render(); },

    onDriverChange() {
      const id = fv('f-driver');
      const box = document.getElementById('driver-license-alert');
      if (!box) return;
      const d = DATA.drivers.find((x) => x.id === id);
      if (!d) { box.innerHTML = ''; return; }
      const st = Logic.licenseStatus(d);
      box.innerHTML = `<div class="banner ${licenseBadgeClass(st.level)}">${Logic.licenseMessage(d)}</div>`;
    },

    async submitTripForm(ev) {
      ev.preventDefault();
      const cfg = DATA.config;
      const driverId = fv('f-driver');
      const driver = DATA.drivers.find((d) => d.id === driverId);
      const startKm = fnum('f-startkm');
      const endKm = fnum('f-endkm');
      const startFuel = fnum('f-startfuel');
      const endFuel = fnum('f-endfuel');

      if (!driver) { alert('Selecciona un conductor.'); return false; }
      if (endKm <= startKm) { alert('El kilometraje final debe ser mayor al inicial.'); return false; }
      if (endFuel < 0) { alert('El combustible final no puede ser negativo.'); return false; }

      const oilAtStart = Logic.oilStatus(cfg).level;
      const licenseAtStart = Logic.licenseStatus(driver).level;

      const distance = Number((endKm - startKm).toFixed(2));
      const refueled = endFuel > startFuel;
      // si se recargó combustible durante/al final del viaje, no hay un consumo negativo:
      // se registra el litraje agregado y el consumo de esta etapa se toma como no disponible.
      const fuelConsumed = refueled ? 0 : Number((startFuel - endFuel).toFixed(2));
      const fuelAdded = refueled ? Number((endFuel - startFuel).toFixed(2)) : 0;
      const consumption = fuelConsumed > 0 ? distance / fuelConsumed : null;

      // si al recargar el tanque terminó con más combustible del que la capacidad
      // configurada permite, la capacidad registrada estaba desactualizada: se corrige.
      const capacityUpdated = endFuel > cfg.tankCapacity;
      if (capacityUpdated) cfg.tankCapacity = endFuel;

      const trip = {
        id: Util.uid(), dateISO: Util.todayISO(), driverId: driver.id, driverName: driver.name,
        startKm, endKm, distance, startFuel, endFuel, fuelConsumed, refueled, fuelAdded,
        consumption, fuelRemaining: endFuel, capacityUpdated,
        oilAlertAtStart: oilAtStart, licenseAlertAtStart: licenseAtStart,
      };
      DATA.trips.push(trip);
      cfg.currentKm = endKm;
      cfg.currentFuel = endFuel;
      const ok = await save();

      tripFeedback = ok ? trip : null;
      oilDangerSeenThisSession = false; // re-evaluar en el próximo viaje
      render();
      return false;
    },

    editDriverPrompt(id) { editingDriverId = id; view = 'conductores'; render(); },
    cancelEditDriver() { editingDriverId = null; render(); },
    async submitDriverForm(ev) {
      ev.preventDefault();
      if (!isAdmin) return false;
      const name = fv('d-name').trim();
      const license = fv('d-license').trim();
      const expiry = fv('d-expiry');
      if (!name || !expiry) return false;
      if (editingDriverId) {
        const d = DATA.drivers.find((x) => x.id === editingDriverId);
        if (d) { d.name = name; d.license = license; d.licenseExpiry = expiry; }
        editingDriverId = null;
      } else {
        DATA.drivers.push({ id: Util.uid(), name, license, licenseExpiry: expiry });
      }
      await save();
      render();
      return false;
    },
    async deleteDriver(id) {
      if (!isAdmin) return;
      if (!confirm('¿Eliminar este conductor?')) return;
      DATA.drivers = DATA.drivers.filter((d) => d.id !== id);
      await save();
      render();
    },

    async deleteTrip(id) {
      if (!isAdmin) return;
      if (!confirm('¿Eliminar este viaje del historial?')) return;
      DATA.trips = DATA.trips.filter((t) => t.id !== id);
      await save();
      render();
    },

    async deleteFuelRefill(id) {
      if (!isAdmin) return;
      if (!confirm('¿Eliminar esta recarga del historial?')) return;
      DATA.fuelRefills = DATA.fuelRefills.filter((r) => r.id !== id);
      await save();
      render();
    },

    async saveConfig(ev) {
      ev.preventDefault();
      if (!isAdmin) return false;
      const cfg = DATA.config;
      cfg.vehicleName = fv('c-name').trim();
      cfg.plate = fv('c-plate').trim();
      cfg.currentKm = fnum('c-km');
      cfg.currentFuel = fnum('c-fuel');
      cfg.tankCapacity = fnum('c-tank');
      cfg.oilIntervalKm = fnum('c-interval');
      cfg.nextOilChangeKm = fnum('c-nextoil');
      cfg.fuelYellowPct = Util.clamp(fnum('c-yellow') / 100, 0, 1);
      cfg.fuelRedPct = Util.clamp(fnum('c-red') / 100, 0, 1);
      const ok = await save();
      if (ok) alert('Configuración guardada.');
      render();
      return false;
    },

    async registerOilChange(ev) {
      ev.preventDefault();
      if (!isAdmin) return false;
      const km = fnum('o-km');
      const note = fv('o-note').trim();
      DATA.oilChanges.push({ id: Util.uid(), dateISO: Util.todayISO(), km, note });
      DATA.config.nextOilChangeKm = km + DATA.config.oilIntervalKm;
      oilDangerSeenThisSession = false;
      const ok = await save();
      if (ok) alert('Cambio de aceite registrado. Próximo cambio en el km ' + DATA.config.nextOilChangeKm);
      render();
      return false;
    },

    async changeAdminPassword(ev) {
      ev.preventDefault();
      if (!isAdmin) return false;
      const p1 = fv('p-new'), p2 = fv('p-confirm');
      if (p1 !== p2) { alert('Las contraseñas no coinciden.'); return false; }
      const salt = Util.genSalt();
      DATA.config.adminSalt = salt;
      DATA.config.adminHash = await Util.hashPassword(p1, salt);
      const ok = await save();
      if (ok) alert('Contraseña de administrador actualizada.');
      render();
      return false;
    },

    async exportExcel() {
      if (!isAdmin) return;
      const result = await Export.exportAll(DATA);
      if (result && !result.ok && result.code !== 'declined') {
        alert('No se pudo exportar (' + (result.message || result.code || 'error') + ').');
      }
    },

    // ---- Asistente de primera vez ----
    wizardGoto(step) { wizard.step = step; render(); },
    wizardSuggestNextOil() {
      const nextEl = document.getElementById('w-nextoil');
      if (!nextEl || nextEl.dataset.touched === '1') return;
      const km = fnum('w-km'), interval = parseFloat(fv('w-interval')) || 0;
      nextEl.value = km + interval;
      nextEl.addEventListener('input', () => { nextEl.dataset.touched = '1'; }, { once: true });
    },
    async wizardSetPassword(ev) {
      ev.preventDefault();
      const p1 = fv('w-pass'), p2 = fv('w-pass2');
      if (p1 !== p2) { document.getElementById('wizard-pass-error').textContent = 'Las contraseñas no coinciden.'; return false; }
      const salt = Util.genSalt();
      wizard.tempSalt = salt;
      wizard.tempHash = await Util.hashPassword(p1, salt);
      wizard.step = 2;
      render();
      return false;
    },
    wizardSaveVehicle(ev) {
      ev.preventDefault();
      wizard.vehicle = {
        vehicleName: fv('w-name').trim(),
        plate: fv('w-plate').trim(),
        currentKm: fnum('w-km'),
        oilIntervalKm: fnum('w-interval'),
        nextOilChangeKm: fnum('w-nextoil'),
        tankCapacity: fnum('w-tank'),
        currentFuel: fnum('w-fuel'),
      };
      wizard.step = 3;
      render();
      return false;
    },
    wizardAddDriver(ev) {
      ev.preventDefault();
      const name = fv('w-d-name').trim();
      const license = fv('w-d-license').trim();
      const expiry = fv('w-d-expiry');
      if (name && expiry) {
        wizard.driverDraft.push({ id: Util.uid(), name, license, licenseExpiry: expiry });
      }
      render();
      return false;
    },
    wizardRemoveDriver(i) { wizard.driverDraft.splice(i, 1); render(); },
    async wizardFinish() {
      const cfg = DATA.config;
      Object.assign(cfg, wizard.vehicle);
      cfg.adminSalt = wizard.tempSalt;
      cfg.adminHash = wizard.tempHash;
      cfg.firstRunDone = true;
      DATA.drivers = DATA.drivers.concat(wizard.driverDraft);
      const ok = await save();
      if (!ok) { render(); return; } // conflicto/error: se queda en el asistente para reintentar
      wizard = null;
      isAdmin = true; // quien configura queda con sesión de administrador activa
      sessionStorage.setItem('ckv_admin_session', '1');
      modal = { type: 'help' };
      view = 'dashboard';
      render();
    },
  };

  window.App = window.App || {};
  window.App.Actions = Actions;

  async function boot() {
    const root = document.getElementById('app-root');
    if (root) root.innerHTML = '<main class="container"><div class="card center-card"><p>Cargando datos…</p></div></main>';
    DATA = await Storage.init();
    render();
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
