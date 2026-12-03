"use client";

import {
  ArrowDownLeft,
  Building2,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, errorMessage, requestBody } from "../lib/api";
import { initial } from "../lib/format";
import { useWorkspace } from "./providers";

export const navigation = [
  {
    path: "/overview",
    title: "Overview",
    icon: LayoutDashboard,
    section: "Workspace",
  },
  { path: "/customers", title: "Customers", icon: Users, section: "Workspace" },
  {
    path: "/invoices",
    title: "Invoices",
    icon: FileText,
    section: "Workspace",
  },
  {
    path: "/payments",
    title: "Payments",
    icon: ArrowDownLeft,
    section: "Workspace",
  },
  {
    path: "/assistant",
    title: "AI Assistant",
    icon: Sparkles,
    section: "Insights",
  },
  {
    path: "/audit",
    title: "Audit Log",
    icon: ClipboardList,
    section: "Administration",
    admin: true,
  },
  {
    path: "/settings",
    title: "Settings",
    icon: Settings2,
    section: "Administration",
  },
];

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>
        LedgerFlow<span className="brand-ai">AI</span>
      </span>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { account, notify, switchOrganization } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const org = account.memberships.find(
    (item) => item.organization.id === account.organizationId,
  )?.organization;
  const location = navigation.find(
    (item) => pathname === item.path || pathname.startsWith(item.path + "/"),
  );
  async function logout() {
    setSigningOut(true);
    try {
      await api("/auth/logout", undefined, requestBody("POST"));
      window.sessionStorage.removeItem("ledgerflow-organization");
      router.replace("/login");
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSigningOut(false);
    }
  }
  return (
    <div className="workspace">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {open && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation menu"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={"sidebar" + (open ? " is-open" : "")}
        aria-label="Workspace sidebar"
      >
        <div className="sidebar-brand">
          <Link href="/overview" onClick={() => setOpen(false)}>
            <Brand />
          </Link>
          <button
            className="icon-button mobile-only"
            type="button"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="organization-switch">
          <span className="organization-icon">
            <Building2 size={17} />
          </span>
          <div>
            <strong>{org?.name}</strong>
            <small>Organization</small>
          </div>
          {account.memberships.length > 1 && (
            <>
              <ChevronDown size={14} />
              <select
                aria-label="Active organization"
                value={account.organizationId}
                onChange={(event) => {
                  switchOrganization(event.target.value);
                  setOpen(false);
                }}
              >
                {account.memberships.map((item) => (
                  <option
                    value={item.organization.id}
                    key={item.organization.id}
                  >
                    {item.organization.name}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        <nav aria-label="Workspace navigation">
          {["Workspace", "Insights", "Administration"].map((section) => (
            <div className="nav-group" key={section}>
              <p>{section}</p>
              {navigation
                .filter(
                  (item) =>
                    item.section === section &&
                    (!item.admin || account.role === "ADMIN"),
                )
                .map((item) => {
                  const Icon = item.icon;
                  const active = location?.path === item.path;
                  return (
                    <Link
                      key={item.path}
                      href={item.path}
                      className={active ? "active" : undefined}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                    >
                      <Icon size={18} />
                      {item.title}
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="avatar">{initial(account.name)}</span>
          <div>
            <strong>{account.name}</strong>
            <small>
              {account.role === "ADMIN" ? "Administrator" : "Member"}
            </small>
          </div>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            disabled={signingOut}
            className="icon-button"
            onClick={() => void logout()}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div>
            <button
              className="icon-button mobile-only"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-root">Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{location?.title ?? "Page"}</strong>
          </div>
          <Link className="top-assistant" href="/assistant">
            <CircleHelp size={17} />
            <span>Ask LedgerFlow</span>
          </Link>
        </header>
        <main id="main" className="main-content">
          {children}
        </main>
      </div>
    </div>
  );
}
