"use client";

import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, errorMessage } from "../lib/api";
import type { Account } from "../lib/types";
import { ErrorBox, Skeleton } from "./ui";

type Workspace = {
  account: Account;
  switchOrganization: (id: string) => void;
  notify: (message: string) => void;
};
const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("Workspace context is unavailable.");
  return context;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 15_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Session>{children}</Session>
    </QueryClientProvider>
  );
}

function Session({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<string>();
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  useEffect(() => {
    setSelected(
      window.sessionStorage.getItem("ledgerflow-organization") ?? undefined,
    );
    setReady(true);
  }, []);
  const session = useQuery({
    queryKey: ["session", selected],
    enabled: ready,
    queryFn: async () => {
      try {
        return await api<Account>("/auth/me", selected);
      } catch (error) {
        if (selected && error instanceof ApiError && error.status === 403) {
          window.sessionStorage.removeItem("ledgerflow-organization");
          setSelected(undefined);
          return api<Account>("/auth/me");
        }
        throw error;
      }
    },
  });
  useEffect(() => {
    if (
      session.error instanceof ApiError &&
      [401, 403].includes(session.error.status)
    )
      router.replace("/login");
  }, [session.error, router]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);
  if (session.isPending)
    return (
      <main className="session-loading">
        <Skeleton />
      </main>
    );
  if (session.error || !session.data)
    return (
      <main className="session-loading">
        <ErrorBox
          message={errorMessage(session.error)}
          retry={() => void session.refetch()}
        />
      </main>
    );
  const switchOrganization = (id: string) => {
    window.sessionStorage.setItem("ledgerflow-organization", id);
    client.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    setSelected(id);
    setMessage("");
    router.push("/overview");
  };
  return (
    <WorkspaceContext.Provider
      value={{ account: session.data, switchOrganization, notify: setMessage }}
    >
      <div key={session.data.organizationId}>{children}</div>
      <div
        role="status"
        aria-live="polite"
        className={message ? "toast" : "sr-only"}
      >
        {message}
      </div>
    </WorkspaceContext.Provider>
  );
}

export function useData<T>(path: string, enabled = true) {
  const { account } = useWorkspace();
  const client = useQueryClient();
  const router = useRouter();
  return useQuery({
    queryKey: [account.organizationId, path],
    enabled,
    queryFn: async () => {
      try {
        return await api<T>(path, account.organizationId);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401)
          router.replace("/login");
        if (error instanceof ApiError && error.status === 403)
          void client.invalidateQueries({ queryKey: ["session"] });
        throw error;
      }
    },
  });
}
