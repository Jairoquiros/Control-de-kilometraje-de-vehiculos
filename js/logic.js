/* logic.js — reglas de negocio: estado del aceite, del combustible, de la licencia y autonomía */
(function () {
  const U = () => window.App.Util;

  // --- Aceite ---
  // niveles: 'ok' | '500' | '250' | 'vencido'
  function oilStatus(cfg) {
    const remaining = cfg.nextOilChangeKm - cfg.currentKm;
    let level = 'ok';
    if (remaining <= 0) level = 'vencido';
    else if (remaining <= 250) level = '250';
    else if (remaining <= 500) level = '500';
    return { remaining, level };
  }

  function oilMessage(status) {
    switch (status.level) {
      case 'vencido':
        return `⚠️ SU MOTOR CORRE PELIGRO — el cambio de aceite está vencido por ${Math.abs(status.remaining)} km.`;
      case '250':
        return `¡Atención! Faltan solo ${status.remaining} km para el próximo cambio de aceite.`;
      case '500':
        return `Aviso: faltan ${status.remaining} km para el próximo cambio de aceite.`;
      default:
        return `Todo en orden. Faltan ${status.remaining} km para el próximo cambio de aceite.`;
    }
  }

  // --- Combustible ---
  // niveles: 'ok' | 'yellow' | 'red', según fracción del tanque consumida
  function fuelStatus(cfg) {
    return fuelStatusFromLiters(cfg.currentFuel, cfg);
  }

  function fuelStatusFromLiters(liters, cfg) {
    const cap = cfg.tankCapacity > 0 ? cfg.tankCapacity : 1;
    const remainingFraction = U().clamp(liters / cap, 0, 1);
    const consumedFraction = 1 - remainingFraction;
    let level = 'ok';
    if (consumedFraction >= cfg.fuelRedPct) level = 'red';
    else if (consumedFraction >= cfg.fuelYellowPct) level = 'yellow';
    return { remainingFraction, consumedFraction, level };
  }

  // --- Rendimiento / autonomía ---
  // promedio de km/L de los últimos N viajes válidos (por defecto 5)
  function avgConsumption(trips, n) {
    n = n || 5;
    const valid = [...trips]
      .filter((t) => t.distance > 0 && t.fuelConsumed > 0)
      .sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1))
      .slice(0, n);
    if (valid.length === 0) return null;
    const totalDist = valid.reduce((s, t) => s + t.distance, 0);
    const totalFuel = valid.reduce((s, t) => s + t.fuelConsumed, 0);
    if (totalFuel <= 0) return null;
    return totalDist / totalFuel;
  }

  function rangeEstimate(cfg, trips) {
    const cons = avgConsumption(trips);
    if (cons == null) return null;
    return cfg.currentFuel * cons;
  }

  // --- Licencia de conductor ---
  // niveles: 'ok' | 'soon' | 'urgent' | 'vencida'
  function licenseStatus(driver) {
    const days = U().daysUntil(driver.licenseExpiry);
    if (days == null) return { days: null, level: 'ok' };
    let level = 'ok';
    if (days < 0) level = 'vencida';
    else if (days <= 7) level = 'urgent';
    else if (days <= 30) level = 'soon';
    return { days, level };
  }

  function licenseMessage(driver) {
    const st = licenseStatus(driver);
    if (st.days == null) return 'Sin fecha de vencimiento registrada.';
    switch (st.level) {
      case 'vencida':
        return `🚫 La licencia de ${driver.name} está VENCIDA hace ${Math.abs(st.days)} día(s).`;
      case 'urgent':
        return `⚠️ La licencia de ${driver.name} vence en ${st.days} día(s).`;
      case 'soon':
        return `Aviso: la licencia de ${driver.name} vence en ${st.days} día(s).`;
      default:
        return `Licencia vigente (vence en ${st.days} día(s)).`;
    }
  }

  window.App = window.App || {};
  window.App.Logic = {
    oilStatus, oilMessage, fuelStatus, fuelStatusFromLiters,
    avgConsumption, rangeEstimate, licenseStatus, licenseMessage,
  };
})();
