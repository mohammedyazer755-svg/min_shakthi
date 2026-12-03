import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Menu,
  X,
  LayoutDashboard,
  Cpu,
  Bell,
  History,
  Settings,
  Radio,
  BarChart3,
  LogOut,
  Server,
  ChevronDown,
  Building2,
  Search,
  Zap,
  FileText,
  Leaf,
  type LucideIcon,
} from 'lucide-react';
import { StatusSummary } from './StatusSummary';
import { useAuth } from '../auth/AuthContext';
import sidebarSilkImg from '../assets/dashboard/sidebar-silk.jpg';
import type { SystemHealth, SnapshotChannel } from '@minsakthi/contracts';
import { deviceStreamStatus } from '../live/status';
import { normalizeRoute, getVisiblePrimaryNav, getVisibleManageNav } from '../navigation/roleNav';
import './workspace-shell.css';

export interface AppShellProps {
  children: React.ReactNode;
  selectedDevice?: string;
  onSelectDevice?: (deviceId: string) => void;
  availableDevices?: string[];
  activeRoute?: string;
  onNavigate?: (route: string) => void;
  health?: SystemHealth | null;
  channels?: SnapshotChannel[];
  socketConnected?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  selectedDevice = 'prototype1',
  onSelectDevice,
  availableDevices = ['prototype1', 'prototype2'],
  activeRoute = '/overview',
  onNavigate,
  health,
  channels = [],
  socketConnected = false,
}) => {
  const { user: authUser, logout } = useAuth();
  const isWorkspacePreview =
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    (window.location.search.includes('view=workspace') || window.location.hash === '#workspace');

  const user =
    authUser ||
    (isWorkspacePreview
      ? {
          id: 'usr_preview',
          siteId: 'site_default',
          email: 'admin@minsakthi.local',
          displayName: 'Workspace Preview',
          role: 'admin' as const,
        }
      : null);

  const stream = deviceStreamStatus(channels, socketConnected, health);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [deviceDropdownOpen, setDeviceDropdownOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const deviceDropdownRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevDrawerOpenRef = useRef(false);

  const dotColor =
    stream.tone === 'positive'
      ? '#6D7A38'
      : stream.tone === 'critical'
        ? '#A52E38'
        : stream.tone === 'warning'
          ? '#B27222'
          : '#8D6E73';

  const normalizedActive = normalizeRoute(activeRoute);

  useEffect(() => {
    if (mobileDrawerOpen && !prevDrawerOpenRef.current) {
      setTimeout(() => closeBtnRef.current?.focus(), 50);
    } else if (!mobileDrawerOpen && prevDrawerOpenRef.current) {
      mobileTriggerRef.current?.focus();
    }
    prevDrawerOpenRef.current = mobileDrawerOpen;
  }, [mobileDrawerOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        if (mobileDrawerOpen) setMobileDrawerOpen(false);
        if (deviceDropdownOpen) setDeviceDropdownOpen(false);
        if (accountMenuOpen) setAccountMenuOpen(false);
        if (searchOpen) setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen, deviceDropdownOpen, accountMenuOpen, searchOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (deviceDropdownRef.current && !deviceDropdownRef.current.contains(target)) {
        setDeviceDropdownOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = (route: string) => {
    onNavigate?.(route);
    setMobileDrawerOpen(false);
    setSearchOpen(false);
  };

  const primaryNavItems = getVisiblePrimaryNav(user?.role);
  const manageNavItems = getVisibleManageNav(user?.role);

  // Extended task shortcuts matching supported real routes
  const sidebarItems = useMemo(() => {
    const items: Array<{ id: string; label: string; route: string; icon: LucideIcon }> = [
      { id: 'overview', label: 'Overview', route: '/overview', icon: LayoutDashboard },
      { id: 'channels', label: 'Channels', route: '/channels', icon: Cpu },
      { id: 'insights-trends', label: 'Insights', route: '/insights/trends', icon: BarChart3 },
      { id: 'energy', label: 'Energy Usage', route: '/energy', icon: Zap },
      { id: 'insights-history', label: 'History', route: '/insights/history', icon: History },
      { id: 'insights-reports', label: 'Reports', route: '/insights/reports', icon: FileText },
      { id: 'alerts', label: 'Alerts', route: '/alerts', icon: Bell },
    ];
    for (const m of manageNavItems) {
      items.push({
        id: m.id,
        label: m.label,
        route: m.route,
        icon: m.iconName === 'Server' ? Server : m.iconName === 'Radio' ? Radio : History,
      });
    }
    items.push({ id: 'settings', label: 'Settings', route: '/settings', icon: Settings });
    return items;
  }, [manageNavItems]);

  const filteredSearchRoutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sidebarItems;
    return sidebarItems.filter(
      (item) => item.label.toLowerCase().includes(q) || item.route.toLowerCase().includes(q)
    );
  }, [searchQuery, sidebarItems]);

  const userInitials = (user?.displayName || user?.email || 'MS')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const siteLabel = user?.siteId
    ? user.siteId === 'site_default' || user.siteId === '11111111-1111-4111-8111-111111111111'
      ? 'Main Campus — Primary Site'
      : /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(user.siteId)
        ? `Facility ${user.siteId.slice(0, 8)}`
        : user.siteId
    : 'Primary Site';

  const getIcon = (name: string) => {
    switch (name) {
      case 'LayoutDashboard':
        return LayoutDashboard;
      case 'Cpu':
        return Cpu;
      case 'BarChart3':
        return BarChart3;
      case 'Bell':
        return Bell;
      case 'Server':
        return Server;
      case 'Radio':
        return Radio;
      case 'History':
        return History;
      case 'Settings':
        return Settings;
      default:
        return LayoutDashboard;
    }
  };

  const isRouteActive = (route: string) => {
    if (route === '/overview') return normalizedActive === '/overview';
    if (route === '/insights/trends') {
      return normalizedActive === '/insights' || normalizedActive === '/insights/trends';
    }
    return normalizedActive === route || normalizedActive.startsWith(`${route}/`);
  };

  return (
    <div className="workspace-shell">
      {/* Skip to main content accessibility link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-4"
        style={{ background: '#762B40', color: '#FFF8F2', fontWeight: 600 }}
      >
        Skip to main content
      </a>

      {/* ── Desktop Full-Height Burgundy Silk Sidebar ── */}
      <aside className="workspace-sidebar" aria-label="Workspace Navigation">
        <div className="workspace-sidebar-header">
          <button
            type="button"
            onClick={() => handleNavClick('/overview')}
            className="workspace-sidebar-brand"
            aria-label="MIN-SAKTHI Home"
          >
            <span className="workspace-sidebar-emblem" aria-hidden="true">
              <svg width="22" height="26" viewBox="0 0 14 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M8.5 1L1 10.5H7L5.5 17L13 7.5H7.5L8.5 1Z"
                  fill="#FFF4E9"
                  stroke="#FFF4E9"
                  strokeWidth="0.4"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div>
              <div className="workspace-sidebar-title">MIN-SAKTHI</div>
              <div className="workspace-sidebar-sub">Energy Intelligence</div>
            </div>
          </button>
        </div>

        <nav className="workspace-sidebar-nav" aria-label="Primary Navigation">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.route);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.route)}
                className="workspace-sidebar-item"
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="w-4 h-4 flex-shrink-0" aria-hidden={true} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="workspace-sidebar-silk-bg" aria-hidden="true">
          <img src={sidebarSilkImg} alt="" className="workspace-sidebar-silk-img" />
        </div>

        <div className="workspace-sidebar-footer">
          <Leaf className="w-4 h-4" style={{ color: '#C7CE93' }} aria-hidden="true" />
          <div className="workspace-sidebar-tagline">
            Smarter Energy for a Sustainable World
          </div>
        </div>
      </aside>

      {/* ── Main Content Column (Compact Top Bar + Warm Ivory Canvas) ── */}
      <div className="workspace-main-col">
        <header className="workspace-header">
          <div className="workspace-topbar-inner">
            <div className="workspace-topbar-left">
              {/* Mobile Hamburger */}
              <button
                ref={mobileTriggerRef}
                type="button"
                onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
                className="lg:hidden p-2 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center"
                style={{ background: '#FFF8F2', border: '1px solid #E5CEC2', color: '#291B20' }}
                aria-label={mobileDrawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
                aria-expanded={mobileDrawerOpen}
                aria-controls="mobile-navigation-drawer"
              >
                {mobileDrawerOpen ? (
                  <X className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Menu className="w-5 h-5" aria-hidden="true" />
                )}
              </button>

              {/* Mobile brand label */}
              <button
                type="button"
                onClick={() => handleNavClick('/overview')}
                className="lg:hidden flex items-center gap-2 text-left"
                aria-label="MIN-SAKTHI Home"
              >
                <span className="text-sm font-bold tracking-wider" style={{ color: '#54202E' }}>
                  MIN-SAKTHI
                </span>
              </button>

              {/* Site Indicator Pill */}
              <div className="workspace-pill hidden md:inline-flex" title={user?.siteId ? `Site ID: ${user.siteId}` : siteLabel}>
                <Building2 className="w-3.5 h-3.5" style={{ color: '#762B40' }} aria-hidden="true" />
                <span>{siteLabel}</span>
              </div>

              {/* Device Selector Dropdown */}
              <div ref={deviceDropdownRef} className="hidden sm:block relative">
                <button
                  type="button"
                  onClick={() => setDeviceDropdownOpen((v) => !v)}
                  className="workspace-pill workspace-device-control cursor-pointer"
                  aria-haspopup="listbox"
                  aria-expanded={deviceDropdownOpen}
                  aria-label={`Active Device: ${selectedDevice}, Status: ${stream.label}`}
                >
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ background: dotColor }}
                    aria-hidden="true"
                  />
                  <span>Device:</span>
                  <span className="font-mono font-semibold">{selectedDevice}</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                </button>

                {deviceDropdownOpen && (
                  <div
                    className="motion-dropdown-enter absolute top-full mt-1.5 left-0 min-w-[210px] rounded-xl overflow-hidden z-50 py-1.5"
                    style={{
                      background: '#FFF8F2',
                      border: '1px solid #D49C98',
                      boxShadow: '0 14px 32px rgba(84, 32, 46, 0.16)',
                    }}
                    role="listbox"
                    aria-label="Select device"
                  >
                    <div
                      className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: '#8D6E73' }}
                    >
                      Configured Devices ({availableDevices.length})
                    </div>
                    {availableDevices.length === 0 ? (
                      <div className="px-3.5 py-2 text-xs" style={{ color: '#684F55' }}>
                        No devices available
                      </div>
                    ) : (
                      availableDevices.map((d) => (
                        <button
                          key={d}
                          role="option"
                          aria-selected={d === selectedDevice}
                          type="button"
                          onClick={() => {
                            onSelectDevice?.(d);
                            setDeviceDropdownOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-mono font-medium transition-colors flex items-center justify-between"
                          style={{
                            color: d === selectedDevice ? '#762B40' : '#291B20',
                            background: d === selectedDevice ? 'rgba(118, 43, 64, 0.08)' : 'transparent',
                          }}
                        >
                          <span>{d}</span>
                          {d === selectedDevice && (
                            <span
                              className="text-[10px] font-sans font-bold px-1.5 py-0.5 rounded"
                              style={{ background: '#762B40', color: '#FFF8F2' }}
                            >
                              ACTIVE
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Live MQTT Status Pill */}
              <div
                className="workspace-pill workspace-pill-live hidden xl:inline-flex"
                role="status"
                aria-label={`Telemetry status: ${stream.label}`}
              >
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: dotColor }}
                  aria-hidden="true"
                />
                <span>{stream.label}</span>
              </div>
            </div>

            {/* Right Controls: Quick Route Search + Notifications + Account */}
            <div className="workspace-topbar-right">
              <div ref={searchWrapRef} className="workspace-search-wrap">
                <div className="workspace-search-box">
                  <Search className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    placeholder="Jump to view..."
                    aria-label="Search workspace views"
                    className="workspace-search-input"
                  />
                  <span className="workspace-search-kbd">Ctrl+K</span>
                </div>

                {searchOpen && (
                  <div
                    className="motion-dropdown-enter absolute right-0 top-full mt-1.5 w-60 rounded-xl overflow-hidden z-50 py-1.5"
                    style={{
                      background: '#FFF8F2',
                      border: '1px solid #D49C98',
                      boxShadow: '0 14px 32px rgba(84, 32, 46, 0.16)',
                    }}
                    role="listbox"
                    aria-label="Quick navigation results"
                  >
                    {filteredSearchRoutes.length === 0 ? (
                      <div className="px-3.5 py-2 text-xs" style={{ color: '#684F55' }}>
                        No matching views
                      </div>
                    ) : (
                      filteredSearchRoutes.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              handleNavClick(item.route);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-[#F2DCD0]/60"
                            style={{ color: '#291B20' }}
                          >
                            <Icon className="w-3.5 h-3.5" style={{ color: '#762B40' }} aria-hidden={true} />
                            <span>{item.label}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleNavClick('/alerts')}
                className="workspace-icon-btn"
                aria-label="View alerts"
                title="Alerts"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
              </button>

              {user && (
                <div ref={accountMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((v) => !v)}
                    className="workspace-account-control"
                    aria-haspopup="menu"
                    aria-expanded={accountMenuOpen}
                    aria-label={`User account menu for ${user.displayName}`}
                  >
                    <div className="workspace-avatar-circle">{userInitials}</div>
                    <div className="hidden sm:flex flex-col items-start leading-tight">
                      <span className="text-xs font-semibold" style={{ color: '#291B20' }}>
                        {user.displayName}
                      </span>
                      <span className="text-[10px] capitalize" style={{ color: '#684F55' }}>
                        {user.role}
                      </span>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 opacity-60 hidden sm:inline" aria-hidden="true" />
                  </button>

                  {accountMenuOpen && (
                    <div
                      className="motion-dropdown-enter absolute right-0 top-full mt-1.5 w-56 rounded-xl overflow-hidden z-50 py-1.5"
                      style={{
                        background: '#FFF8F2',
                        border: '1px solid #D49C98',
                        boxShadow: '0 14px 32px rgba(84, 32, 46, 0.16)',
                      }}
                      role="menu"
                      aria-label="User Account Options"
                    >
                      <div className="px-4 py-2.5 border-b" style={{ borderColor: '#EAD6CA' }}>
                        <div className="text-xs font-bold" style={{ color: '#291B20' }}>
                          {user.displayName}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: '#684F55' }}>
                          {user.email}
                        </div>
                        <div className="mt-1">
                          <span
                            className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded"
                            style={{ background: '#F2DCD0', color: '#762B40' }}
                          >
                            {user.role} Privilege
                          </span>
                        </div>
                      </div>

                      <div className="py-1">
                        <button
                          role="menuitem"
                          type="button"
                          onClick={() => {
                            onNavigate?.('/settings');
                            setAccountMenuOpen(false);
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-[#F2DCD0]/60"
                          style={{ color: '#291B20' }}
                        >
                          <Settings className="w-3.5 h-3.5" style={{ color: '#762B40' }} aria-hidden="true" />
                          <span>Personal Preferences</span>
                        </button>

                        <button
                          role="menuitem"
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            logout();
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-red-50 text-red-700"
                        >
                          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileDrawerOpen && (
          <div
            id="mobile-navigation-drawer"
            className="fixed inset-0 z-40 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
          >
            <div
              className="motion-drawer-backdrop fixed inset-0"
              style={{ background: 'rgba(41, 27, 32, 0.45)', backdropFilter: 'blur(4px)' }}
              onClick={() => setMobileDrawerOpen(false)}
            />

            <nav
              className="motion-drawer-slide relative w-72 max-w-[85%] h-full flex flex-col z-10"
              style={{
                background: 'linear-gradient(180deg, #54202E 0%, #762B40 100%)',
                color: '#FFF8F2',
                boxShadow: '4px 0 24px rgba(0,0,0,0.22)',
              }}
            >
              <div className="flex items-center justify-between p-4 border-b border-white/15">
                <div className="flex items-center gap-2.5">
                  <span className="workspace-sidebar-emblem" aria-hidden="true">
                    <Zap className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold leading-none text-[#FFF8F2]">MIN-SAKTHI</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#F2DCD0]/80 mt-0.5">
                      Navigation
                    </div>
                  </div>
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-2.5 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-[#FFF8F2]/80"
                  aria-label="Close navigation drawer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-4 border-b border-white/15">
                <label
                  htmlFor="device-select-mobile"
                  className="block text-[10px] font-bold uppercase tracking-widest mb-1.5 text-[#F2DCD0]/80"
                >
                  Active Device &amp; Status
                </label>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: dotColor }} aria-hidden="true" />
                  <select
                    id="device-select-mobile"
                    value={selectedDevice}
                    onChange={(e) => {
                      onSelectDevice?.(e.target.value);
                      setMobileDrawerOpen(false);
                    }}
                    className="w-full text-xs font-mono font-semibold px-3 py-2.5 rounded-lg min-h-[44px]"
                    style={{
                      background: 'rgba(255, 248, 242, 0.14)',
                      border: '1px solid rgba(255, 248, 242, 0.25)',
                      color: '#FFF8F2',
                    }}
                  >
                    {availableDevices.map((d) => (
                      <option key={d} value={d} style={{ color: '#291B20' }}>
                        {d} ({stream.label})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 p-3 space-y-1 overflow-y-auto">
                {primaryNavItems.map((item) => {
                  const Icon = getIcon(item.iconName);
                  const active = isRouteActive(item.route);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.route)}
                      className="workspace-sidebar-item min-h-[44px]"
                      aria-current={active ? 'page' : undefined}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => handleNavClick('/energy')}
                  className="workspace-sidebar-item min-h-[44px]"
                  aria-current={isRouteActive('/energy') ? 'page' : undefined}
                >
                  <Zap className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span>Energy Usage</span>
                </button>

                {manageNavItems.length > 0 && (
                  <>
                    <div className="workspace-sidebar-divider">
                      {user?.role === 'admin' ? 'Admin Management' : 'Operations'}
                    </div>
                    {manageNavItems.map((item) => {
                      const Icon = getIcon(item.iconName);
                      const active = isRouteActive(item.route);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavClick(item.route)}
                          className="workspace-sidebar-item min-h-[44px]"
                          aria-current={active ? 'page' : undefined}
                        >
                          <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </>
                )}

                <div className="workspace-sidebar-divider">Account</div>
                <button
                  type="button"
                  onClick={() => handleNavClick('/settings')}
                  className="workspace-sidebar-item min-h-[44px]"
                  aria-current={isRouteActive('/settings') ? 'page' : undefined}
                >
                  <Settings className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span>Personal Preferences</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    logout();
                  }}
                  className="workspace-sidebar-item min-h-[44px]"
                  style={{ color: '#FAD4D4' }}
                >
                  <LogOut className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>

              <div className="p-4 border-t border-white/15">
                <StatusSummary health={health} channels={channels} socketConnected={socketConnected} className="w-full" />
              </div>
            </nav>
          </div>
        )}

        {/* Content Container */}
        <main
          id="main-content"
          style={{ viewTransitionName: 'workspace-content' }}
          tabIndex={-1}
          className="flex-1 min-w-0 p-4 sm:p-6 lg:p-7 max-w-[1520px] mx-auto w-full outline-hidden"
        >
          <div key={normalizedActive} className="motion-page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

export default AppShell;
