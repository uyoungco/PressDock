import type { ReactNode } from "react";
import {
  ImagePermissionContext,
  type RefreshImagePermission,
} from "./image-permission";

/** 为列表及其详情/预览子树的图片组件提供刷新当前列表以重新登记图片许可的能力。 */
export function ImagePermissionProvider({
  onRefresh,
  children,
}: {
  onRefresh: RefreshImagePermission;
  children: ReactNode;
}) {
  return (
    <ImagePermissionContext.Provider value={onRefresh}>
      {children}
    </ImagePermissionContext.Provider>
  );
}
