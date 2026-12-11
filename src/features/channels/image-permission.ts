import { createContext, useContext } from "react";

export type RefreshImagePermission = () => Promise<unknown>;

export const ImagePermissionContext =
  createContext<RefreshImagePermission | null>(null);

export function useImagePermissionRefresh() {
  return useContext(ImagePermissionContext);
}
