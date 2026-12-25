import {
  CalendarClock,
  CreditCard,
  FileCheck2,
  HardHat,
  Inbox,
  LogOut,
  MapPin,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { NavTab, PlanStatus } from '../types';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  companyName?: string;
  userEmail?: string;
  planStatus?: PlanStatus;
  isSuperAdmin?: boolean;
  onSignOut?: () => void;
  stats: {
    todayJobs: number;
    flaggedCompliance: number;
    savedQuotes: number;
    openLeads?: number;
    pendingPayments?: number;
  };
}

const NAV_ITEMS: {
  id: NavTab;
  index: string;
  label: string;
  icon: typeof CalendarClock;
}[] = [
  { id: 'dispatch', index: '1', label: 'Dispatch Board', icon: CalendarClock },
  { id: 'quoting', index: '2', label: 'Aerial Quoting', icon: MapPin },
  { id: 'leads', index: '3', label: 'Job Leads', icon: Inbox },
  { id: 'field', index: '4', label: 'Field Crew App', icon: HardHat },
  {
    id: 'compliance',
    index: '5',
    label: 'Dump Tickets & Compliance',
    icon: FileCheck2,
  },
  {
    id: 'billing',
    index: '6',
    label: 'Billing & Plans',
    icon: CreditCard,
  },
];

function BrandMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="28" height="28" rx="6" fill="#14532D" />
      <rect
        x="0.5"
        y="0.5"
        width="27"
        height="27"
        rx="5.5"
        stroke="#22C55E"
        strokeOpacity="0.35"
      />
      <path
        d="M6.5 19.5L11.5 9.5L16.5 19.5H6.5Z"
        stroke="#F59E0B"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 19.5L18.8 12.8L22 19.5H15.5Z"
        fill="#22C55E"
        fillOpacity="0.85"
      />
      <line
        x1="5.5"
        y1="21.5"
        x2="22.5"
        y2="21.5"
        stroke="#F1F5F9"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  companyName,
  userEmail,
  planStatus = 'trial',
  isSuperAdmin = false,
  onSignOut,
  stats,
}: SidebarProps) {
  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const visibleNavItems = isSuperAdmin
    ? [
        ...NAV_ITEMS,
        {
          id: 'admin' as NavTab,
          index: '7',
          label: 'Super Admin',
          icon: ShieldAlert,
        },
      ]
    : NAV_ITEMS;

  const badgeConfig =
    planStatus === 'active'
      ? {
          label: 'Active Plan',
          className:
            'bg-green-500/15 border-green-500/40 text-green-300',
        }
      : planStatus === 'pending_verification'
      ? {
          label: 'Pending Verification',
          className:
            'bg-amber-500/20 border-amber-500/50 text-amber-200',
        }
      : {
          label: '7-Day Free Trial',
          className:
            'bg-amber-500/15 border-amber-500/35 text-amber-300',
        };

  const navContent = (
    <div className="flex flex-col h-full bg-[#0f1722] border-r border-[#233043]">
      {/* Brand header */}
      <div className="flex items-center justify-between h-16 px-5 border-b border-[#233043] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark />
          <span
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            TerraTrack
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#182334] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 xl:px-3 py-4 xl:py-5 space-y-1">
        <p className="px-3 pb-2 text-xs font-medium text-slate-400">
          Operations
        </p>
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 xl:gap-3 px-2.5 xl:px-3 py-2.5 rounded-lg text-[13px] xl:text-sm font-medium transition-colors duration-150 text-left ${
                active
                  ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-[#131c29] border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-amber-400' : 'text-slate-400'
                }`}
              />
              <span className="whitespace-nowrap flex-1">
                {item.index}. {item.label}
              </span>
              {item.id === 'leads' && (stats.openLeads ?? 0) > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded bg-green-600/25 border border-green-600/50 text-[10px] font-mono font-bold tabular-nums text-green-300 shrink-0">
                  {stats.openLeads}
                </span>
              )}
              {item.id === 'admin' && (stats.pendingPayments ?? 0) > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-500/60 text-[10px] font-mono font-bold tabular-nums text-amber-200 shrink-0">
                  {stats.pendingPayments}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Clean unboxed workspace summary */}
      <div className="px-5 py-5 border-t border-[#233043] space-y-3">
        <p className="text-xs font-medium text-slate-400">Today at a glance</p>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span>Dispatched jobs</span>
            <span className="font-mono tabular-nums text-slate-100 font-medium">
              {stats.todayJobs}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Saved aerial quotes</span>
            <span className="font-mono tabular-nums text-slate-100 font-medium">
              {stats.savedQuotes}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Open job leads</span>
            <span
              className={`font-mono tabular-nums font-medium ${
                (stats.openLeads ?? 0) > 0 ? 'text-green-400' : 'text-slate-100'
              }`}
            >
              {stats.openLeads ?? 0}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Compliance flags</span>
            <span
              className={`font-mono tabular-nums font-medium ${
                stats.flaggedCompliance > 0 ? 'text-red-400' : 'text-green-400'
              }`}
            >
              {stats.flaggedCompliance}
            </span>
          </div>
        </div>
        <div className="pt-3 border-t border-[#233043] space-y-2.5">
          {companyName && (
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-100 truncate">
                  {companyName}
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold tracking-wide whitespace-nowrap ${badgeConfig.className}`}
                >
                  {badgeConfig.label}
                </span>
              </div>
              {userEmail && (
                <p className="text-[11px] text-slate-400 truncate">
                  {userEmail}
                </p>
              )}
            </div>
          )}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          )}
          <div className="text-[11px] text-slate-500 leading-relaxed">
            Tree Service · Demolition · Landscaping
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left rail */}
      <aside className="hidden lg:block w-[272px] xl:w-[296px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[300px] max-w-[90vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
