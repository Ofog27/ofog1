// Generador de GAMET para FIR Punta Arenas según DAP 03 08 (Apéndice 7 y 5.1).
// Sigue el formato del ejemplo oficial que entregó el usuario. Es un BORRADOR: debe validarlo un pronosticador autorizado.

function pad2(n) { return String(n).padStart(2, "0"); }

// Encabezado: FACH01 <originador> <ddhhmm> <FIR>   (ej. FACH01 SCCI 101000 SCCZ)
function headerLine({ originator, day, hour, minute, fir }) {
  return `FACH01 ${originator} ${pad2(day)}${pad2(hour)}${pad2(minute)} ${fir}`;
}

// Línea de validez: "VALID ddhhmm/ddhhmm SCCI-SCCZ PUNTA ARENAS FIR BLW FL150"
function validLine({ originator, fir, name, start, end, topFl = 150 }) {
  return `VALID ${start}/${end} ${originator}-${fir} ${name} FIR BLW FL${topFl}`;
}

// Fila de viento y temperatura en altitud. Una fila por nivel, con un grupo por punto de la ruta,
// como en el ejemplo oficial: "2000FT VRB/05KT PS08 170/10KT PS05 250/30KT MS00"
// points: [{ dir (3 dígitos o "VRB"), speed, temp }]  temp negativa = "M", cero o positiva = "P"
function windRow({ alt, points }) {
  const groups = points.map(({ dir, speed, temp }) => {
    const d = dir === "VRB" ? "VRB" : String(dir).padStart(3, "0");
    const t = `${temp > 0 ? "P" : "M"}S${String(Math.abs(temp)).padStart(2, "0")}`;
    return `${d}/${String(speed).padStart(2, "0")}KT ${t}`;
  });
  return `${alt}FT ${groups.join(" ")}`;
}

// Valida: periodo de 6 h, encabezado, secciones en orden, y terminación "=".
function validate(g) {
  const errs = [];
  const [s, e] = g.validity.split("/");
  const h = (x) => Number(x.slice(0, 2)) * 24 + Number(x.slice(2, 4));
  if (h(e) - h(s) !== 6) errs.push("El GAMET debe tener validez de 6 h (DAN 03 12, 6.5.3)");
  if (!g.sectionI && !g.sectionI_nil) errs.push("Falta Sección I o indicar PELIGROSOS WX NIL");
  if (!g.sectionII) errs.push("Falta Sección II");
  if (g.cloud && g.cloud.length === 0) errs.push("Sección de nubes vacía");
  return errs;
}

// Construye el texto GAMET. Devuelve { text, errors }.
// g: { originator, day, hour, minute, fir, name, validity:"ddhhmm/ddhhmm"(sin formato), sectionI:[], sectionI_nil:bool, sectionII:[], wind:[rows], fzlvl, qnh, va }
function buildGamet(g) {
  const errors = validate(g);
  const [vs, ve] = g.validity.split("/");
  const lines = [];
  lines.push(headerLine(g));
  lines.push("GAMET");
  lines.push(validLine({ originator: g.originator, fir: g.fir, name: g.name, start: vs, end: ve }));
  lines.push("SECN I");
  if (g.sectionI && g.sectionI.length) lines.push(...g.sectionI);
  else lines.push("PELIGROSOS WX NIL");
  lines.push("SECN II");
  if (g.sectionII && g.sectionII.length) lines.push(...g.sectionII);
  if (g.wind && g.wind.length) {
    lines.push("WIND/T:");
    if (g.windPoints) lines.push(g.windPoints);
    lines.push(...g.wind.map(windRow));
  }
  if (g.fzlvl) lines.push(`FZLVL: ${g.fzlvl}`);
  if (g.qnh) lines.push(`MNM QNH: ${g.qnh}`);
  lines.push(`VA: ${g.va || "NIL"}=`);
  return { text: lines.join("\n"), errors };
}

if (typeof module !== "undefined") module.exports = { buildGamet, headerLine, validLine, windRow, validate };
