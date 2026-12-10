import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Outlet } from "react-router";
import { useSession } from "@/entities/session";
import { me } from "@/features/auth";
import { AppHeader } from "@/widgets/app-header";
import { AppSidebar } from "@/widgets/app-sidebar";

/** Admin bisa menambah atau mencabut role selagi orangnya masih masuk, jadi data akunnya diambil ulang. */
function useFreshAccount() {
  const token = useSession((s) => s.token);
  const setUser = useSession((s) => s.setUser);
  const { data } = useQuery({ queryKey: ["session", token], queryFn: me, enabled: Boolean(token), staleTime: 60_000, retry: false });
  useEffect(() => {
    if (data) setUser(data);
  }, [data, setUser]);
}

export function DashboardLayout() {
  useFreshAccount();
  return (
    <div className="fixed inset-0 flex overflow-hidden bg-bg">
      <AppSidebar />
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader />
        {/*
          scrollbar-gutter: stable — ruang scrollbar selalu disediakan, sehingga
          konten tidak bergeser ke samping saat halaman berganti antara panjang
          (ada scrollbar) dan pendek (tanpa scrollbar), mis. Overview ↔ Timeline.
        */}
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-8 [scrollbar-gutter:stable] lg:px-6">
          <div className="mx-auto max-w-wide">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
