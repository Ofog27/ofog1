// Pruebas: node taf/taf.test.js
const assert = require("node:assert");
const t = require("./taf.js");

assert.strictEqual(t.windGroup({ dir: 240, speed: 8, gust: 0 }), "24008KT");
assert.strictEqual(t.windGroup({ dir: 240, speed: 8, gust: 18 }), "24008G18KT");
assert.strictEqual(t.windGroup({ dir: 240, speed: 8, gust: 15 }), "24008KT"); // diferencia < 10 KT
assert.strictEqual(t.windGroup({ dir: 90, speed: 2, gust: 0 }), "VRB02KT");
assert.strictEqual(t.windGroup({ dir: 90, speed: 0, gust: 0 }), "00000KT");
assert.strictEqual(t.windGroup({ dir: 270, speed: 105, gust: 0 }), "270P99KT");

assert.strictEqual(t.visGroup(12000), "9999");
assert.strictEqual(t.visGroup(3450), "3400");
assert.strictEqual(t.visGroup(7200), "7000");
assert.strictEqual(t.visGroup(650), "0650");

assert.strictEqual(t.isCavok(10000, [], []), true);
assert.strictEqual(t.isCavok(10000, [{ cover: "SCT", base: 3000 }], []), false);
assert.strictEqual(t.isCavok(10000, [{ cover: "SCT", base: 6000 }], []), true);

assert.strictEqual(t.durationHours("1212/1224"), 12);

// TAF completo de 12 h, nacional (validez 1212/2400 usando formato ddhh/ddhh)
const r = t.buildTaf({
  kind: "TAF",
  station: "SCHR",
  issue: { day: 28, hour: 11, minute: 30 },
  validity: "2812/2900",
  wind: { dir: 240, speed: 12, gust: 22 },
  vis: 9000,
  weather: [],
  clouds: [{ cover: "BKN", base: 2000 }],
  changes: [
    { indicator: "BECMG", period: "2814/2816", wind: { dir: 280, speed: 8, gust: 0 } },
    { indicator: "TEMPO", period: "2818/2822", weather: ["SHRA"], vis: 4000, clouds: [{ cover: "OVC", base: 800 }], tempoHours: 2 },
  ],
  forecaster: "SCSC IA",
});
assert.deepStrictEqual(r.errors, []);
assert.ok(r.text.startsWith("FTCH01 SCHR 281130\n"));
assert.ok(r.text.includes("TAF SCHR 281130Z 2812/2900 24012G22KT 9000 BKN020"));
assert.ok(r.text.includes("BECMG 2814/2816 28008KT"));
assert.ok(r.text.includes("TEMPO 2818/2822 4000 SHRA OVC008"));
assert.ok(r.text.trimEnd().endsWith("SCSC IA="));

// Error: falta pronosticador
const e = t.buildTaf({ kind: "TAF", station: "SCCI", issue: { day: 1, hour: 0, minute: 0 }, validity: "0100/0124", wind: { dir: 0, speed: 0 }, vis: 10000, clouds: [] , changes: []});
assert.ok(e.errors.some((x) => x.includes("pronosticador")));

// Error: TEMPO total >= 6 h en TAF de 12 h
const e2 = t.buildTaf({ kind: "TAF", station: "SCHR", issue: { day: 1, hour: 12, minute: 0 }, validity: "0112/0200", wind: { dir: 0, speed: 0 }, vis: 9000, clouds: [], changes: [
  { indicator: "TEMPO", period: "0114/0115", tempoHours: 3 },
  { indicator: "TEMPO", period: "0118/0119", tempoHours: 3 },
], forecaster: "SCSC IA" });
assert.ok(e2.errors.some((x) => x.includes("TEMPO total")));

console.log("OK: todas las pruebas de taf.js pasaron");
