import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** Aksi menu ⋯ dijalankan sesudah menu tertutup; beri satu giliran event loop. */
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

/** Pilih satu aksi dari menu ⋯ milik `name`. */
export async function pickRowAction(name: string, action: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
  await settle();
}

/** Untuk daftar berisi satu baris: tunggu menunya muncul, lalu pilih aksinya. */
export async function pickOnlyRowAction(action: string) {
  await userEvent.click(await screen.findByRole("button", { name: /^Actions for / }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
  await settle();
}

/** Aksi yang ditawarkan menu ⋯ milik `name`; kosong bila barisnya tidak punya menu. */
export async function rowActionLabels(name: string): Promise<string[]> {
  const trigger = screen.queryByRole("button", { name: `Actions for ${name}` });
  if (!trigger) return [];
  await userEvent.click(trigger);
  const labels = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim() ?? "");
  await userEvent.keyboard("{Escape}");
  await settle();
  return labels;
}
