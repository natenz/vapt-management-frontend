import { useState } from "react";
import { CVSS_V4_METRICS } from "@/shared/lib/cvss";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

const impact = (who: string): Record<string, string> => ({
  H: `All data or the whole service of ${who} is affected.`,
  L: "Part of it is affected, without full control or total loss.",
  N: `No effect on ${who}.`,
});

/** Arti tiap pilihan, ringkas; penjelasan lengkapnya ada di detail temuan (dari server). */
const TIPS: Record<string, Record<string, string>> = {
  AV: { N: "Exploited remotely, including from the internet.", A: "Only from the same or a connected network.", L: "Needs local access or a user opening a file.", P: "Must physically touch the device." },
  AC: { L: "No safeguards to bypass; repeatable.", H: "Safeguards or special conditions must be passed." },
  AT: { N: "No particular condition on the target is needed.", P: "Needs a certain configuration or timing." },
  PR: { N: "No login needed.", L: "An ordinary account.", H: "High privileges, for example administrator." },
  UI: { N: "No action from a user.", P: "An ordinary, unintentional action.", A: "A deliberate action, for example opening a file." },
  VC: impact("the vulnerable system"), VI: impact("the vulnerable system"), VA: impact("the vulnerable system"),
  SC: impact("other systems"), SI: impact("other systems"), SA: impact("other systems"),
};

const GROUPS = [
  { title: "Exploitability", codes: ["AV", "AC", "AT", "PR", "UI"], prefix: "" },
  { title: "Vulnerable system", codes: ["VC", "VI", "VA"], prefix: "Vulnerable System " },
  { title: "Subsequent system (other systems affected)", codes: ["SC", "SI", "SA"], prefix: "Subsequent System " },
] as const;

/** 11 metrik dasar CVSS 4.0 sebagai tombol pilihan. Terkontrol: pilihan datang dari pemanggil. */
export function Cvss4Calculator({ picks, onPick }: { picks: Record<string, string | undefined>; onPick: (code: string, value: string) => void }) {
  // Keterangan pilihan yang terakhir disentuh, per kelompok.
  const [hints, setHints] = useState<Record<string, string>>({});

  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map((group) => (
        <div key={group.title} className="flex min-w-0 flex-col gap-2">
          <p className="text-caption font-medium text-ink">{group.title}</p>
          {group.codes.map((code) => {
            const metric = CVSS_V4_METRICS.find((m) => m.code === code)!;
            return (
              <div key={code} role="group" aria-label={`${metric.name} (${code})`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body-sm text-ink-secondary">{`${metric.name.replace(group.prefix, "")} (${code})`}</span>
                <span className="flex flex-wrap gap-1">
                  {metric.values.map((value) => {
                    const pressed = picks[code] === value.code;
                    const tip = `${metric.name.replace(group.prefix, "")}, ${value.name}: ${TIPS[code]?.[value.code] ?? ""}`;
                    const show = () => setHints((h) => ({ ...h, [group.title]: tip }));
                    return (
                      <Button
                        key={value.code}
                        type="button"
                        size="sm"
                        variant={pressed ? "solid" : "quiet"}
                        className={cn(!pressed && "border border-border-strong")}
                        aria-pressed={pressed}
                        title={TIPS[code]?.[value.code]}
                        onMouseEnter={show}
                        onFocus={show}
                        onClick={() => {
                          show();
                          onPick(code, value.code);
                        }}
                      >
                        {value.name}
                      </Button>
                    );
                  })}
                </span>
              </div>
            );
          })}
          <p className="min-h-4 text-caption text-ink-muted">{hints[group.title]}</p>
        </div>
      ))}
    </div>
  );
}
