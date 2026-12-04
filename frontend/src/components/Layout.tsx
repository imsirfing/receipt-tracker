import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BarChart3, ClipboardList, Copy, FileText, GitCompare, LogOut, MessageSquare, MoreHorizontal, Receipt, RefreshCw, Search, ShieldCheck, Tag, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../auth-context";
import { triggerIngest, getIngestStatus, listPending, getMe, listDuplicateCandidates } from "../api";
import CommandPalette from "./CommandPalette";

const baseNav = [
  { to: "/", label: "Dashboard", icon: BarChart3, writeOnly: false, ownerOnly: false },
  { to: "/review", label: "Review", icon: ClipboardList, writeOnly: false, ownerOnly: true },
  { to: "/receipts", label: "Receipts", icon: Receipt, writeOnly: false, ownerOnly: false },
  { to: "/reports", label: "Reports", icon: FileText, writeOnly: false, ownerOnly: false },
  { to: "/reconciliation", label: "Reconcile", icon: GitCompare, writeOnly: false, ownerOnly: false },
  { to: "/chat", label: "Chat report", icon: MessageSquare, writeOnly: false, ownerOnly: false },
  { to: "/cash-boxes", label: "Cash Boxes", icon: Wallet, writeOnly: false, ownerOnly: false },
];

export default function Layout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [isOwner, setIsOwner] = useState(false);
  const [canWrite, setCanWrite] = useState(true);

  useEffect(() => {
    listPending().then(data => setPendingCount(data.total)).catch(() => {});
    getMe().then(me => {
      setIsOwner(me.is_owner);
      setCanWrite(me.role === "write" || me.is_owner);
      if (me.is_owner) {
        listDuplicateCandidates().then(items => setDuplicateCount(items.length)).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  const nav = [
    ...baseNav.filter(item => (!item.writeOnly || canWrite) && (!item.ownerOnly || isOwner)),
    ...(isOwner ? [
      { to: "/duplicates", label: "Duplicates", icon: Copy, writeOnly: false },
      { to: "/admin/access", label: "Access", icon: ShieldCheck, writeOnly: false },
      { to: "/admin/payees", label: "Payee Rules", icon: Tag, writeOnly: false },
    ] : []),
  ];

  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await triggerIngest();
      // Poll for completion
      let attempts = 0;
      let sawRunning = false; // guard against stale running=false before task starts
      const maxAttempts = 120; // 2 minutes of polling
      await new Promise<void>((resolve) => {
        const poll = setInterval(async () => {
          attempts++;
          try {
            const status = await getIngestStatus();
            if (status.running) {
              sawRunning = true;
            }
            if (!status.running && sawRunning) {
              clearInterval(poll);
              if (status.last_error) {
                toast.error(`Sync error: ${status.last_error}`);
              } else {
                toast.success(`Synced — ${status.last_processed ?? 0} new receipt${status.last_processed !== 1 ? "s" : ""}`);
                setLastSync(new Date());
              }
              resolve();
            } else if (attempts >= maxAttempts) {
              clearInterval(poll);
              toast.error("Sync timed out — check back in a moment");
              resolve();
            }
          } catch {
            clearInterval(poll);
            toast.error("Lost contact with backend during sync");
            resolve();
          }
        }, 1000);
      });
    } catch {
      toast.error("Sync failed — check backend logs");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      <CommandPalette />
      <aside className="hidden md:flex w-60 bg-white border-r border-slate-200 p-4 flex-col">
        <div className="text-lg font-semibold mb-4 text-indigo-700">Receipts</div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center justify-center gap-2 w-full mb-5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
        >
          <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
          {syncing ? "Syncing…" : "Sync Inbox"}
        </button>
        {lastSync && (
          <div className="text-xs text-slate-400 text-center mt-1">
            Last synced {lastSync.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        )}
        {/* Cmd+K search button */}
        <button
          onClick={() => {
            const ev = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true });
            window.dispatchEvent(ev);
          }}
          className="flex items-center gap-2 w-full mb-4 px-3 py-2 rounded-lg border border-slate-200 text-slate-500 text-sm hover:bg-slate-50 transition-colors"
        >
          <Search size={14} />
          <span className="flex-1 text-left text-slate-400">Search…</span>
          <kbd className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-400">⌘K</kbd>
        </button>
        <nav className="flex-1 space-y-1">
          {nav.map(({ to, label, icon: Icon }) => {
            const active = location.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                  active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon size={16} /> {label}
                {label === "Review" && pendingCount > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full leading-none">
                    {pendingCount}
                  </span>
                )}
                {label === "Duplicates" && duplicateCount > 0 && (
                  <span className="ml-auto bg-amber-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full leading-none">
                    {duplicateCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="text-xs text-slate-500 mt-4 mb-1 truncate">{user?.email}</div>
        <button
          onClick={() => signOut()}
          className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"
        >
          <LogOut size={14} /> Sign out
        </button>
      </aside>
      <main className="flex-1 p-4 md:p-8 pb-20 md:pb-0 overflow-auto">
        <Outlet />
      </main>
      {/* Mobile bottom nav */}
      <MobileNav
        nav={nav}
        pendingCount={pendingCount}
        duplicateCount={duplicateCount}
        syncing={syncing}
        onSync={handleSync}
        onSignOut={() => signOut()}
      />
    </div>
  );
}

// ─── Mobile bottom nav with "More" drawer ───────────────────────────────────

const PRIMARY_LABELS = ["Dashboard", "Review", "Receipts", "Reports"];

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  writeOnly?: boolean;
  ownerOnly?: boolean;
}

interface MobileNavProps {
  nav: NavItem[];
  pendingCount: number;
  duplicateCount: number;
  syncing: boolean;
  onSync: () => void;
  onSignOut: () => void;
}

function MobileNav({ nav, pendingCount, duplicateCount, syncing, onSync, onSignOut }: MobileNavProps) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryNav = nav.filter(item => PRIMARY_LABELS.includes(item.label));
  const secondaryNav = nav.filter(item => !PRIMARY_LABELS.includes(item.label));

  // Close sheet on route change
  useEffect(() => { setMoreOpen(false); }, [location.pathname]);

  const hasMoreBadge = secondaryNav.some(n => n.label === "Duplicates") && duplicateCount > 0;

  return (
    <>
      {/* Backdrop + sheet — only mounted when open */}
      {moreOpen && (
        <>
          <div
            className="fixed inset-0 z-40 md:hidden"
            onClick={() => setMoreOpen(false)}
          />
          <div className="fixed left-0 right-0 bottom-[57px] z-50 md:hidden bg-white rounded-t-2xl shadow-2xl border-t border-slate-200">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <span className="text-sm font-semibold text-slate-700">More</span>
              <button
                onClick={() => setMoreOpen(false)}
                className="text-slate-400 active:text-slate-700 p-2 -mr-1"
              >
                <X size={18} />
              </button>
            </div>
            <div className="px-4 pb-6 space-y-1">
              {secondaryNav.map(({ to, label, icon: Icon }) => {
                const active = location.pathname === to;
                const displayLabel = label === "Chat report" ? "Chat" : label;
                return (
                  <Link
                    key={to}
                    to={to}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                      active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 active:bg-slate-100"
                    }`}
                  >
                    <Icon size={18} />
                    {displayLabel}
                    {label === "Duplicates" && duplicateCount > 0 && (
                      <span className="ml-auto bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {duplicateCount > 9 ? "9+" : duplicateCount}
                      </span>
                    )}
                  </Link>
                );
              })}
              <button
                onClick={() => { setMoreOpen(false); onSync(); }}
                disabled={syncing}
                className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-medium text-slate-600 active:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw size={18} className={syncing ? "animate-spin" : ""} />
                {syncing ? "Syncing…" : "Sync Inbox"}
              </button>
              <button
                onClick={onSignOut}
                className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-medium text-red-500 active:bg-red-50"
              >
                <LogOut size={18} />
                Sign out
              </button>
            </div>
          </div>
        </>
      )}

      {/* Bottom tab bar */}
      <nav className="fixed bottom-0 left-0 right-0 md:hidden bg-white border-t border-slate-200 flex z-50">
        {primaryNav.map(({ to, label, icon: Icon }) => {
          const active = location.pathname === to;
          return (
            <Link
              key={to}
              to={to}
              className={`flex-1 relative flex flex-col items-center justify-center py-2 min-h-[57px] text-xs ${
                active ? "text-indigo-700" : "text-slate-500"
              }`}
            >
              <Icon size={22} />
              <span className="mt-1">{label}</span>
              {label === "Review" && pendingCount > 0 && (
                <span className="absolute top-1.5 right-[calc(50%-18px)] bg-red-500 text-white text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded-full leading-none">
                  {pendingCount > 9 ? "9+" : pendingCount}
                </span>
              )}
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(v => !v)}
          className={`flex-1 relative flex flex-col items-center justify-center py-2 min-h-[57px] text-xs ${
            moreOpen ? "text-indigo-700" : "text-slate-500"
          }`}
        >
          <MoreHorizontal size={22} />
          <span className="mt-1">More</span>
          {hasMoreBadge && (
            <span className="absolute top-1.5 right-[calc(50%-18px)] bg-amber-500 w-2 h-2 rounded-full" />
          )}
        </button>
      </nav>
    </>
  );
}
