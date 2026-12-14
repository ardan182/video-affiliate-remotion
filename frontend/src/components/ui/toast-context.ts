import { createContext, useContext } from "react";

export type ToastTone = "default" | "error" | "success";

export const ToastContext = createContext<
  (message: string, tone?: ToastTone) => void
>(() => undefined);

export const useToast = () => useContext(ToastContext);
