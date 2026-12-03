import type { ReactNode } from "react";
import { WorkspaceProvider } from "../../components/providers";
import { Shell } from "../../components/shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
