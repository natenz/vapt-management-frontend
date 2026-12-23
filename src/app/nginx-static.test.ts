import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// nginx tidak ikut jalan di tes, jadi nginx.conf dibaca sebagai teks. Yang dijaga hanya aturan yang gampang rusak
// tanpa kelihatan di aplikasi: jawaban API ikut dikompres, atau HTML tersimpan setahun di peramban.
const conf = readFileSync(resolve(__dirname, "../../nginx.conf"), "utf8").replace(/^\s*#.*$/gm, "");
const location = (path: string) => {
  const start = conf.indexOf(`location ${path} {`);
  if (start < 0) throw new Error(`location ${path} tidak ada di nginx.conf`);
  return conf.slice(start, conf.indexOf("}", start));
};

describe("nginx.conf: berkas statis", () => {
  it("mengompres JavaScript, CSS, SVG, dan JSON di /assets/", () => {
    expect(location("/assets/")).toMatch(/gzip on;/);
    for (const type of ["application/javascript", "text/css", "image/svg+xml", "application/json"]) {
      expect(location("/assets/")).toContain(type);
    }
  });

  it("kompresi hanya menyala di /assets/, jadi jawaban /api/ (membawa token login) tidak ikut", () => {
    expect(conf.match(/gzip on;/g)).toHaveLength(1);
  });

  it("berkas /assets/ disimpan lama, dan yang tidak ada dijawab 404, bukan index.html", () => {
    expect(location("/assets/")).toMatch(/expires 1y;/);
    expect(location("/assets/")).toMatch(/try_files \$uri =404;/);
  });

  it("index.html selalu ditanyakan ulang ke server, supaya versi baru langsung terpakai sesudah deploy", () => {
    expect(location("/")).toMatch(/expires -1;/);
    expect(location("/")).toMatch(/try_files \$uri \$uri\/ \/index\.html;/);
  });
});
