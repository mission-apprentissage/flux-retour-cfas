"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import styles from "./AlerteEphemere.module.css";

const AUTO_HIDE_MS = 5000;

type ToastSeverity = "success" | "error" | "warning" | "info";

interface ToastState {
  open: boolean;
  message: string;
  severity: ToastSeverity;
  // Incrémenté à chaque nouveau toast : force le redémarrage du timer d'auto-hide et le remount de l'Alert.
  nonce: number;
}

interface AlerteEphemereContextValue {
  toastSuccess: (message: string) => void;
  toastError: (message: string) => void;
  toastWarning: (message: string) => void;
  toastInfo: (message: string) => void;
}

const AlerteEphemereContext = createContext<AlerteEphemereContextValue | null>(null);

/** Alert DSFR épinglée en bas à droite. Remplace `useToaster` (Chakra), non monté en App Router. */
export function AlerteEphemereProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>({ open: false, message: "", severity: "success", nonce: 0 });

  const showToast = useCallback(
    (severity: ToastSeverity) => (message: string) =>
      setToast((current) => ({ open: true, message, severity, nonce: current.nonce + 1 })),
    []
  );

  const closeToast = useCallback(() => setToast((current) => ({ ...current, open: false })), []);

  useEffect(() => {
    if (!toast.open) {
      return;
    }
    const timer = setTimeout(closeToast, AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [toast.open, toast.nonce, closeToast]);

  const value = useMemo<AlerteEphemereContextValue>(
    () => ({
      toastSuccess: showToast("success"),
      toastError: showToast("error"),
      toastWarning: showToast("warning"),
      toastInfo: showToast("info"),
    }),
    [showToast]
  );

  return (
    <AlerteEphemereContext.Provider value={value}>
      {children}
      {toast.open && (
        <div className={styles.viewport} role="status" aria-live="polite">
          <div className={styles.toast}>
            <Alert
              key={toast.nonce}
              severity={toast.severity}
              small
              closable
              onClose={closeToast}
              description={toast.message}
            />
          </div>
        </div>
      )}
    </AlerteEphemereContext.Provider>
  );
}

export function useAlerteEphemere(): AlerteEphemereContextValue {
  const ctx = useContext(AlerteEphemereContext);
  if (!ctx) {
    throw new Error("useAlerteEphemere doit être utilisé dans un AlerteEphemereProvider");
  }
  return ctx;
}
