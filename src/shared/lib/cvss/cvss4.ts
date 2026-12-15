/**
 * Skor CVSS v4.0, diterjemahkan dari kalkulator FIRST (cvss_score.js, max_composed.js, max_severity.js),
 * https://github.com/FIRSTdotorg/cvss-v4-calculator (commit c5b0d409). Lisensinya ada di cvss4-lookup.ts.
 * Cermin internal/cvss/v4.go di BE; urutan operasinya sama supaya pembulatan pecahannya juga sama.
 */
import { V4_LOOKUP } from "./cvss4-lookup";

type Metrics = Readonly<Record<string, string>>;

/** Nilai sah metrik di luar metrik dasar (threat, environmental, supplemental). */
export const CVSS_V4_OPTIONAL: Readonly<Record<string, readonly string[]>> = {
  E: ["X", "A", "P", "U"],
  CR: ["X", "H", "M", "L"], IR: ["X", "H", "M", "L"], AR: ["X", "H", "M", "L"],
  MAV: ["X", "N", "A", "L", "P"], MAC: ["X", "L", "H"], MAT: ["X", "N", "P"], MPR: ["X", "N", "L", "H"], MUI: ["X", "N", "P", "A"],
  MVC: ["X", "H", "L", "N"], MVI: ["X", "H", "L", "N"], MVA: ["X", "H", "L", "N"],
  MSC: ["X", "H", "L", "N"], MSI: ["X", "S", "H", "L", "N"], MSA: ["X", "S", "H", "L", "N"],
  S: ["X", "N", "P"], AU: ["X", "N", "Y"], R: ["X", "A", "U", "I"], V: ["X", "D", "C"], RE: ["X", "L", "M", "H"],
  U: ["X", "Clear", "Green", "Amber", "Red"],
};

/** Tingkat keparahan tiap nilai, untuk mengukur jarak antar vektor. */
const LEVELS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  AV: { N: 0.0, A: 0.1, L: 0.2, P: 0.3 },
  PR: { N: 0.0, L: 0.1, H: 0.2 },
  UI: { N: 0.0, P: 0.1, A: 0.2 },
  AC: { L: 0.0, H: 0.1 },
  AT: { N: 0.0, P: 0.1 },
  VC: { H: 0.0, L: 0.1, N: 0.2 },
  VI: { H: 0.0, L: 0.1, N: 0.2 },
  VA: { H: 0.0, L: 0.1, N: 0.2 },
  SC: { H: 0.1, L: 0.2, N: 0.3 },
  SI: { S: 0.0, H: 0.1, L: 0.2, N: 0.3 },
  SA: { S: 0.0, H: 0.1, L: 0.2, N: 0.3 },
  CR: { H: 0.0, M: 0.1, L: 0.2 },
  IR: { H: 0.0, M: 0.1, L: 0.2 },
  AR: { H: 0.0, M: 0.1, L: 0.2 },
};

// Vektor terparah tiap tingkat EQ; EQ3 bergantung pada EQ6.
const MAX_EQ1 = [
  ["AV:N/PR:N/UI:N/"],
  ["AV:A/PR:N/UI:N/", "AV:N/PR:L/UI:N/", "AV:N/PR:N/UI:P/"],
  ["AV:P/PR:N/UI:N/", "AV:A/PR:L/UI:P/"],
];
const MAX_EQ2 = [["AC:L/AT:N/"], ["AC:H/AT:N/", "AC:L/AT:P/"]];
const MAX_EQ3EQ6: Readonly<Record<string, readonly string[]>> = {
  "00": ["VC:H/VI:H/VA:H/CR:H/IR:H/AR:H/"],
  "01": ["VC:H/VI:H/VA:L/CR:M/IR:M/AR:H/", "VC:H/VI:H/VA:H/CR:M/IR:M/AR:M/"],
  "10": ["VC:L/VI:H/VA:H/CR:H/IR:H/AR:H/", "VC:H/VI:L/VA:H/CR:H/IR:H/AR:H/"],
  "11": [
    "VC:L/VI:H/VA:L/CR:H/IR:M/AR:H/", "VC:L/VI:H/VA:H/CR:H/IR:M/AR:M/", "VC:H/VI:L/VA:H/CR:M/IR:H/AR:M/",
    "VC:H/VI:L/VA:L/CR:M/IR:H/AR:H/", "VC:L/VI:L/VA:H/CR:H/IR:H/AR:M/",
  ],
  "21": ["VC:L/VI:L/VA:L/CR:H/IR:H/AR:H/"],
};
const MAX_EQ4 = [["SC:H/SI:S/SA:S/"], ["SC:H/SI:H/SA:H/"], ["SC:L/SI:L/SA:L/"]];
const MAX_EQ5 = [["E:A/"], ["E:P/"], ["E:U/"]];

// Kedalaman tiap tingkat EQ dalam satuan 0,1.
const DEPTH_EQ1 = [1, 4, 5];
const DEPTH_EQ2 = [1, 2];
const DEPTH_EQ3EQ6: Readonly<Record<string, number>> = { "00": 7, "01": 6, "10": 8, "11": 8, "21": 10 };
const DEPTH_EQ4 = [6, 5, 4];

/** Metrik modified (M...) menimpa nilai dasarnya; E, CR, IR, AR yang kosong dianggap terparah. */
function effective(metrics: Metrics, code: string): string {
  let value = metrics[code] ?? "";
  if (!value || value === "X") {
    if (code === "E") return "A";
    if (code === "CR" || code === "IR" || code === "AR") return "H";
    value = "";
  }
  const modified = metrics[`M${code}`];
  return modified && modified !== "X" ? modified : value;
}

/** Tingkat keenam EQ (MacroVector). */
function macroVector(metrics: Metrics): number[] {
  const is = (code: string, value: string) => effective(metrics, code) === value;

  const network = is("AV", "N") && is("PR", "N") && is("UI", "N");
  const some = is("AV", "N") || is("PR", "N") || is("UI", "N");
  const eq1 = network ? 0 : some && !is("AV", "P") ? 1 : 2;
  const eq2 = is("AC", "L") && is("AT", "N") ? 0 : 1;
  const eq3 = is("VC", "H") && is("VI", "H") ? 0 : is("VC", "H") || is("VI", "H") || is("VA", "H") ? 1 : 2;
  const eq4 = is("MSI", "S") || is("MSA", "S") ? 0 : is("SC", "H") || is("SI", "H") || is("SA", "H") ? 1 : 2;
  const exploit = effective(metrics, "E");
  const eq5 = exploit === "P" ? 1 : exploit === "U" ? 2 : 0;
  const eq6 = (is("CR", "H") && is("VC", "H")) || (is("IR", "H") && is("VI", "H")) || (is("AR", "H") && is("VA", "H")) ? 0 : 1;
  return [eq1, eq2, eq3, eq4, eq5, eq6];
}

function valueIn(metric: string, vector: string): string {
  const rest = vector.slice(vector.indexOf(metric) + metric.length + 1);
  const end = rest.indexOf("/");
  return end > 0 ? rest.slice(0, end) : rest;
}

const DISTANCE_ORDER = ["AV", "PR", "UI", "AC", "AT", "VC", "VI", "VA", "SC", "SI", "SA", "CR", "IR", "AR"];

/** Jarak vektor ini dari vektor terparah pertama yang tidak lebih ringan darinya. */
function distances(metrics: Metrics, eq: number[]): Record<string, number> {
  const distance: Record<string, number> = {};
  for (const m1 of MAX_EQ1[eq[0]!]!) {
    for (const m2 of MAX_EQ2[eq[1]!]!) {
      for (const m36 of MAX_EQ3EQ6[`${eq[2]}${eq[5]}`]!) {
        for (const m4 of MAX_EQ4[eq[3]!]!) {
          for (const m5 of MAX_EQ5[eq[4]!]!) {
            const highest = m1 + m2 + m36 + m4 + m5;
            let fits = true;
            for (const code of DISTANCE_ORDER) {
              distance[code] = LEVELS[code]![effective(metrics, code)]! - LEVELS[code]![valueIn(code, highest)]!;
              fits = fits && distance[code]! >= 0;
            }
            if (fits) return distance;
          }
        }
      }
    }
  }
  return distance;
}

/** Skor CVSS v4.0 dari semua metrik yang ada (dasar, threat, environmental). */
export function cvss4Score(metrics: Metrics): number {
  if (["VC", "VI", "VA", "SC", "SI", "SA"].every((code) => effective(metrics, code) === "N")) return 0;

  const eq = macroVector(metrics);
  let value = V4_LOOKUP[eq.join("")]!;
  // Skor MacroVector yang satu tingkat lebih ringan; undefined bila tingkat itu tidak ada.
  const lower = (...changed: number[]): number | undefined => V4_LOOKUP[eq.map((level, i) => (changed.includes(i) ? level + 1 : level)).join("")];

  const [eq3, eq6] = [eq[2]!, eq[5]!];
  let lowerEq3Eq6: number | undefined;
  if (eq6 === 1 && (eq3 === 0 || eq3 === 1)) lowerEq3Eq6 = lower(2);
  else if (eq3 === 1 && eq6 === 0) lowerEq3Eq6 = lower(5);
  else if (eq3 === 0 && eq6 === 0) {
    // Dua jalan turun, ambil yang skornya lebih tinggi.
    const left = lower(5);
    const right = lower(2);
    lowerEq3Eq6 = left !== undefined && right !== undefined && left > right ? left : right;
  } else lowerEq3Eq6 = lower(2, 5);

  const d = distances(metrics, eq);
  const step = 0.1;
  let sum = 0;
  let existing = 0;
  const add = (next: number | undefined, distance: number, depth: number) => {
    if (next === undefined) return;
    existing += 1;
    sum += (value - next) * (distance / (depth * step));
  };

  add(lower(0), d.AV! + d.PR! + d.UI!, DEPTH_EQ1[eq[0]!]!);
  add(lower(1), d.AC! + d.AT!, DEPTH_EQ2[eq[1]!]!);
  add(lowerEq3Eq6, d.VC! + d.VI! + d.VA! + d.CR! + d.IR! + d.AR!, DEPTH_EQ3EQ6[`${eq3}${eq6}`]!);
  add(lower(3), d.SC! + d.SI! + d.SA!, DEPTH_EQ4[eq[3]!]!);
  // EQ5 tidak punya jarak di dalam tingkatnya, tapi tetap ikut jadi pembagi rata-rata.
  if (lower(4) !== undefined) existing += 1;

  if (existing > 0) value -= sum / existing;
  return Math.round(Math.min(10, Math.max(0, value)) * 10) / 10;
}
