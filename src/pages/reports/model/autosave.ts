import { ApiError } from "@/shared/api";

/** Isi yang tersimpan di server, dan versinya (nomor revisi atau `updated_at`). */
export type Snapshot<V, Version> = { values: V; version: Version };

/**
 * saved = tidak ada yang belum tersimpan; dirty = menunggu berhenti mengetik; invalid = isian belum sah, jadi belum
 * dikirim; conflict = orang lain mengubah isian yang sama, menunggu dipilih.
 */
export type AutosaveStatus = "saved" | "dirty" | "saving" | "invalid" | "failed" | "conflict";

export type Conflict<V> = { [K in keyof V]: { field: K; theirs: V[K] } }[keyof V];

export type AutosaveState<V> = {
  draft: V;
  status: AutosaveStatus;
  /** Sebab `invalid` atau `failed`. */
  message?: string;
  conflicts: Conflict<V>[];
  /** Naik tiap kali `draft` berubah bukan karena ketikan (gabungan dari server), supaya form menampilkan nilainya. */
  outside: number;
};

export type SaveRequest<V, Version> = {
  /** Hanya isian yang berubah. */
  changes: Partial<V>;
  /** Semua isian saat dikirim, dan isian terakhir yang tersimpan. */
  values: V;
  base: V;
  /** Isi menurut server, untuk isian yang perubahannya tidak menaikkan versi. */
  stored: V;
  version: Version;
};

type Options<V, Version> = {
  initial: Snapshot<V, Version>;
  /** Menolak dengan ApiError 409 kalau isinya sudah diubah orang lain sejak `version`. */
  save: (request: SaveRequest<V, Version>) => Promise<Snapshot<V, Version>>;
  load: () => Promise<Snapshot<V, Version>>;
  newer: (a: Version, b: Version) => boolean;
  validate?: (draft: V) => string | undefined;
  /** Menggabungkan isian yang diubah dua orang; undefined kalau tidak bisa, jadi ditanyakan. */
  combine?: <K extends keyof V>(key: K, base: V[K], mine: V[K], theirs: V[K]) => V[K] | undefined;
  onSaved?: () => void;
  /** Jeda sesudah ketikan terakhir. */
  delay?: number;
};

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Sama, selain spasi di ujung teks yang dirapikan server. */
export const sameText = (a: unknown, b: unknown) => {
  const tidy = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (typeof v === "string" ? v.trim() : v));
  return tidy(a) === tidy(b);
};
/** Berapa kali berturut-turut mencoba lagi kalau orang lain terus menyimpan di saat yang sama. */
const MAX_RETRIES = 5;

/**
 * Menyimpan sendiri sesudah berhenti mengetik. Hanya satu penyimpanan berjalan pada satu waktu, ketikan tidak pernah
 * diganti, dan perubahan orang lain digabung per isian: yang bertabrakan ditanyakan, sisanya langsung dipakai.
 */
export class Autosave<V extends object, Version> {
  private state: AutosaveState<V>;
  /** Isian yang dianggap tersimpan, dilihat dari form. */
  private base: V;
  /** Isian menurut server. Beda dari `base` kalau server merapikan teksnya (mis. spasi di ujung). */
  private server: V;
  private version: Version;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  /** Yang sudah dikirim tapi belum pasti tersimpan: jawabannya bisa hilang di jalan, atau baru sebagian yang masuk. */
  private attempts: Partial<V>[] = [];
  private saves = 0;
  private discarded = false;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: Options<V, Version>) {
    const { values, version } = options.initial;
    this.base = this.server = values;
    this.version = version;
    this.state = { draft: values, status: "saved", conflicts: [], outside: 0 };
  }

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Ada yang belum sampai ke server. */
  get unsaved() { return !this.discarded && this.state.status !== "saved"; }

  /** Buang yang belum tersimpan (dipilih user saat meninggalkan bagian ini). */
  discard() {
    this.discarded = true;
    clearTimeout(this.timer);
  }

  update(patch: Partial<V>) {
    this.set({ draft: { ...this.state.draft, ...patch } });
    // Yang sedang menyimpan melihat ketikan baru sendiri sesudah selesai.
    if (!this.running) this.schedule();
  }

  /** Simpan sekarang. Hasilnya false kalau masih ada yang tidak bisa disimpan (belum sah, gagal, atau bertabrakan). */
  async flush(): Promise<boolean> {
    do {
      clearTimeout(this.timer);
      await (this.running ?? this.send());
    } while (this.state.status === "dirty");
    return this.state.status === "saved";
  }

  /** Pakai data yang baru diambil, kecuali kalau ada ketikan yang belum tersimpan atau datanya lebih lama. */
  adopt(fresh: Snapshot<V, Version>) {
    if (this.unsaved || this.discarded || this.options.newer(this.version, fresh.version)) return;
    this.merge(fresh);
  }

  /** Ambil data terbaru dan gabungkan dengan ketikan. */
  async refresh() {
    let fresh: Snapshot<V, Version>;
    let saves: number;
    do {
      await this.running;
      saves = this.saves;
      fresh = await this.options.load();
      // Ada yang tersimpan sejak diminta: jawabannya sudah basi.
    } while (this.running || saves !== this.saves);
    this.merge(fresh);
    this.schedule();
  }

  /** Pilihan untuk isian yang bertabrakan. */
  async resolve(field: keyof V, keep: "mine" | "theirs") {
    const conflict = this.state.conflicts.find((c) => c.field === field);
    if (!conflict) return;
    this.base = { ...this.base, [field]: conflict.theirs };
    this.set({
      conflicts: this.state.conflicts.filter((c) => c !== conflict),
      ...(keep === "theirs" ? { draft: { ...this.state.draft, [field]: conflict.theirs }, outside: this.state.outside + 1 } : {}),
    });
    if (this.state.conflicts.length === 0) await this.flush();
  }

  private set(patch: Partial<AutosaveState<V>>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  private keys() { return Object.keys(this.base) as (keyof V)[]; }

  private changed() { return this.keys().filter((key) => !same(this.state.draft[key], this.base[key])); }

  /** Status yang menahan penyimpanan, atau undefined kalau ada yang siap dikirim. */
  private held(): Pick<AutosaveState<V>, "status" | "message"> | undefined {
    if (this.state.conflicts.length > 0) return { status: "conflict", message: undefined };
    if (this.changed().length === 0) return { status: "saved", message: undefined };
    const message = this.options.validate?.(this.state.draft);
    return message ? { status: "invalid", message } : undefined;
  }

  private schedule() {
    clearTimeout(this.timer);
    if (this.discarded) return;
    const held = this.held();
    this.set(held ?? { status: "dirty", message: undefined });
    if (!held) this.timer = setTimeout(() => void this.send(), this.options.delay ?? 900);
  }

  private send(): Promise<void> {
    this.running ??= this.sendChanges().finally(() => {
      this.running = undefined;
      // Diketik selama penyimpanan berjalan: tunggu berhenti mengetik lagi.
      if (this.state.status === "saving") this.schedule();
    });
    return this.running;
  }

  private async sendChanges() {
    for (let attempt = 0; ; attempt++) {
      const held = this.held();
      if (held) return this.set(held);
      this.set({ status: "saving", message: undefined });
      const keys = this.changed();
      const sent = this.state.draft;
      const changes = Object.fromEntries(keys.map((key) => [key, sent[key]])) as Partial<V>;
      try {
        this.attempts.push(changes);
        const saved = await this.options.save({ changes, values: sent, base: this.base, stored: this.server, version: this.version });
        this.accept(saved, sent, keys);
        this.options.onSaved?.();
        return;
      } catch (error) {
        try {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt >= MAX_RETRIES) throw error;
          const fresh = await this.options.load();
          // Isinya tidak berubah, jadi bukan karena orang lain (mis. kode temuan sudah dipakai).
          if (same(fresh.version, this.version) && same(fresh.values, this.server)) throw error;
          this.merge(fresh);
        } catch (reason) {
          return this.set({ status: "failed", message: reason instanceof Error ? reason.message : "Could not save" });
        }
      }
    }
  }

  private accept(saved: Snapshot<V, Version>, sent: V, keys: (keyof V)[]) {
    this.saves++;
    this.attempts = [];
    this.base = { ...this.base };
    this.server = { ...this.server };
    for (const key of keys) {
      this.base[key] = sent[key];
      this.server[key] = saved.values[key];
    }
    // Isian yang tidak dikirim tapi ikut berubah (dihitung ulang server, atau diubah orang di sela-selanya).
    this.merge(saved);
  }

  private merge(fresh: Snapshot<V, Version>) {
    const { draft } = this.state;
    const base = { ...this.base };
    const next = { ...draft };
    const conflicts = this.state.conflicts.filter((c) => !same(draft[c.field], fresh.values[c.field]));
    let changed = false;
    for (const key of this.keys()) {
      const theirs = fresh.values[key];
      if (same(theirs, this.server[key])) continue;
      const own = this.attempts.find((sent) => key in sent && sameText(sent[key], theirs));
      if (own) {
        base[key] = own[key] as V[typeof key];
        continue;
      }
      if (same(draft[key], theirs)) {
        base[key] = theirs;
        continue;
      }
      const both = same(draft[key], base[key]) ? theirs : this.options.combine?.(key, base[key], draft[key], theirs);
      if (both !== undefined) {
        base[key] = theirs;
        next[key] = both;
        changed = true;
      } else {
        const conflict = { field: key, theirs } as Conflict<V>;
        const known = conflicts.findIndex((c) => c.field === key);
        if (known < 0) conflicts.push(conflict); else conflicts[known] = conflict;
      }
    }
    this.base = base;
    this.server = fresh.values;
    this.version = fresh.version;
    this.set({ draft: next, conflicts, outside: this.state.outside + (changed ? 1 : 0) });
  }
}
