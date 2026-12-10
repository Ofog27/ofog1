// Generador de TAF según DAP 03 08 (ED 2/FEB 2011, Enm 1/JUL 2021) y DAP 03 11 (Apéndice 4).
// Módulo puro: sin red ni DOM. Los valores de pronóstico entran como objetos; la salida es texto TAF.
// Es un BORRADOR: debe ser validado por un pronosticador autorizado antes de emitirse.

const FEW_SCT_BKN_OVC = ["FEW", "SCT", "BKN", "OVC"];

function pad2(n) { return String(n).padStart(2, "0"); }

// Grupo de validez "ddhh/ddhh" (DAP 03 08 2.3.3)
function validityGroup(startDay, startHour, endDay, endHour) {
  return `${pad2(startDay)}${pad2(startHour)}/${pad2(endDay)}${pad2(endHour)}`;
}

// Viento de superficie (DAP 03 08 2.2.1)
function windGroup({ dir, speed, gust }) {
  if (speed < 1) return "00000KT";
  const d = dir === "VRB" || speed < 3 ? "VRB" : String(dir).padStart(3, "0");
  const s = speed >= 100 ? "P99" : String(speed).padStart(2, "0");
  const g = gust && gust - speed >= 10 ? `G${String(gust).padStart(2, "0")}` : "";
  return `${d}${s}${g}KT`;
}

// Visibilidad reinante en metros (DAP 03 08 2.2.2)
function visGroup(m) {
  if (m >= 10000) return "9999";
  if (m < 800) return String(Math.floor(m / 50) * 50).padStart(4, "0");
  if (m < 5000) return String(Math.floor(m / 100) * 100).padStart(4, "0");
  return String(Math.floor(m / 1000) * 1000).padStart(4, "0");
}

// Nubes en orden de capas, hasta cuatro (DAP 03 08 2.2.4). base en pies.
function cloudGroups(layers) {
  if (!layers || layers.length === 0) return [];
  return layers.map(({ cover, base, cb }) => {
    if (!FEW_SCT_BKN_OVC.includes(cover)) throw new Error(`Cobertura inválida: ${cover}`);
    const h = String(Math.round(base / 100)).padStart(3, "0");
    return `${cover}${h}${cb ? "CB" : ""}`;
  });
}

// CAVOK sólo si visibilidad >= 10 km, sin nubes bajo 5000 ft ni CB, y sin fenómenos.
function isCavok(vis, layers, weather) {
  const noLow = (layers || []).every((l) => l.base >= 5000 && !l.cb);
  return vis >= 10000 && noLow && (!weather || weather.length === 0);
}

// Hora en formato TAF completa: ddhhmmZ
function issueGroup(day, hour, minute) {
  return `${pad2(day)}${pad2(hour)}${pad2(minute)}Z`;
}

// Duración en horas de un grupo de cambio "d1h1/d2h2" (mismo mes, sin cruce de mes)
function durationHours(group) {
  const [a, b] = group.split("/");
  const h = (g) => Number(g.slice(0, 2)) * 24 + Number(g.slice(2, 4));
  return h(b) - h(a);
}

// Valida reglas de duración de cambios (DAP 03 08 2.3.4, 2.3.5, 2.5)
function validateChanges(validity, changes) {
  const errs = [];
  const tafHours = durationHours(validity);
  let tempoTotal = 0;
  for (const c of changes) {
    const dur = durationHours(c.period);
    if (c.indicator === "BECMG" && dur > 4) errs.push(`BECMG ${c.period} supera 4 h`);
    if (c.indicator === "BECMG" && dur > 2) errs.push(`BECMG ${c.period} supera las 2 h normales`);
    if (c.indicator === "TEMPO") {
      if (dur > 1 && c.tempoHours === undefined) errs.push(`TEMPO ${c.period} requiere subdividirse`);
      tempoTotal += c.tempoHours !== undefined ? c.tempoHours : Math.min(dur, 1);
    }
  }
  if (changes.length >= 5) errs.push("Número de grupos de cambio/probabilidad debe ser menor a 5");
  const limit = tafHours <= 12 ? 6 : 12;
  if (tempoTotal >= limit) errs.push(`TEMPO total ${tempoTotal} h debe ser menor a ${limit} h`);
  return errs;
}

// Construye el TAF. Devuelve { text, errors }.
// params: { kind:"TAF"|"AMD"|"COR", station, issue:{day,hour,minute}, validity:"ddhh/ddhh",
//   wind, vis, weather:[], clouds:[{cover,base,cb}], changes:[{indicator,period,...}], forecaster }
function buildTaf(p) {
  const errors = [];
  const type = p.kind === "AMD" ? "TAF AMD" : p.kind === "COR" ? "TAF COR" : "TAF";
  const lines = [];
  const body = [];

  body.push(`${type} ${p.station} ${issueGroup(p.issue.day, p.issue.hour, p.issue.minute)} ${p.validity}`);
  body.push(windGroup(p.wind));

  const cavok = isCavok(p.vis, p.clouds, p.weather);
  if (cavok) {
    body.push("CAVOK");
  } else {
    body.push(visGroup(p.vis));
    if (p.weather && p.weather.length) {
      if (p.weather.length > 3) errors.push("Máximo tres fenómenos por grupo (DAP 03 08 2.2.3)");
      body.push(p.weather.join(" "));
    }
    const cl = cloudGroups(p.clouds);
    if (cl.length) body.push(cl.join(" "));
    else body.push("NSC");
  }

  for (const c of p.changes || []) {
    const head = c.indicator === "PROB" ? `PROB${c.prob}` : c.indicator;
    const period = c.period ? ` ${c.period}` : "";
    const elems = [];
    if (c.wind) elems.push(windGroup(c.wind));
    if (c.vis !== undefined) elems.push(cavok ? "CAVOK" : visGroup(c.vis));
    if (c.weather) elems.push(c.weather.join(" "));
    if (c.clouds) elems.push(cloudGroups(c.clouds).join(" ") || "NSC");
    body.push(`${head}${period} ${elems.join(" ")}`.trim());
  }
  errors.push(...validateChanges(p.validity, p.changes || []));

  if (!p.forecaster) errors.push("Falta código del pronosticador (DAP 03 11, 2.1.6.6)");

  // Texto final: grupos separados por espacio, "=" al cierre (DAP 03 08 2.1.3)
  const tafLine = body.join(" ") + "=";
  lines.push(`FTCH01 ${p.station} ${issueGroup(p.issue.day, p.issue.hour, p.issue.minute).slice(0, 6)}`);
  lines.push(tafLine);
  if (p.forecaster) lines.push(`${p.forecaster}=`);
  return { text: lines.join("\n"), errors };
}

if (typeof module !== "undefined") module.exports = { buildTaf, windGroup, visGroup, cloudGroups, isCavok, validityGroup, durationHours, validateChanges };
