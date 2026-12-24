import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * False once the device says it lost its connection while the page was open.
 * Not `navigator.onLine`: Safari can start with that false on a connection
 * that works.
 */
export const useOnline = () =>
  useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true,
  );
