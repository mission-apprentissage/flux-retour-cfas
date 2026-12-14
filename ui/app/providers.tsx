"use client";

import { QueryClientProvider } from "@tanstack/react-query";

import { AlerteEphemereProvider } from "@/app/_components/AlerteEphemere";
import { queryClient } from "@/common/queryClient";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AlerteEphemereProvider>{children}</AlerteEphemereProvider>
    </QueryClientProvider>
  );
}
