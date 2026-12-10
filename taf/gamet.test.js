// Pruebas: node taf/gamet.test.js
const assert = require("node:assert");
const g = require("./gamet.js");

assert.strictEqual(g.headerLine({ originator: "SCCI", day: 10, hour: 10, minute: 0, fir: "SCCZ" }), "FACH01 SCCI 101000 SCCZ");
assert.strictEqual(g.validLine({ originator: "SCCI", fir: "SCCZ", name: "PUNTA ARENAS", start: "101200", end: "101800" }),
  "VALID 101200/101800 SCCI-SCCZ PUNTA ARENAS FIR BLW FL150");
assert.strictEqual(g.windRow({ alt: 2000, points: [
  { dir: "VRB", speed: 5, temp: 8 }, { dir: 170, speed: 10, temp: 5 }, { dir: 250, speed: 30, temp: 0 } ] }),
  "2000FT VRB/05KT PS08 170/10KT PS05 250/30KT MS00");

const r = g.buildGamet({
  originator: "SCCI", day: 10, hour: 10, minute: 0, fir: "SCCZ", name: "PUNTA ARENAS",
  validity: "101200/101800", sectionI: ["SFC WIND: S57 N OF S60 E OF W072 270/20KT"], sectionII: ["PSYS: NIL"],
  windPoints: "S47W074 N OF S51W071 S51W071 N OF S56W068", wind: [{ alt: 2000, points: [{ dir: "VRB", speed: 5, temp: 8 }] }],
  fzlvl: "2000FT AMSL", qnh: "987HPA", va: "NIL",
});
assert.deepStrictEqual(r.errors, []);
assert.ok(r.text.startsWith("FACH01 SCCI 101000 SCCZ\nGAMET\nVALID 101200/101800"));
assert.ok(r.text.endsWith("VA: NIL="));

const bad = g.buildGamet({ originator: "SCCI", day: 10, hour: 10, minute: 0, fir: "SCCZ", name: "PUNTA ARENAS", validity: "101200/101900", sectionII: [] });
assert.ok(bad.errors.some((x) => x.includes("6 h")));

console.log("OK: pruebas de gamet.js pasaron");
