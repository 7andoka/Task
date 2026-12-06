import React from 'react';
import { motion } from 'motion/react';
import { 
  CheckSquare, 
  Users, 
  LogOut, 
  Moon, 
  Sun, 
  Languages,
  Menu,
  X,
  Smartphone,
  Monitor,
  BarChart3,
  ClipboardList,
  Settings as SettingsIcon,
  RefreshCw,
  LogIn,
  Truck,
  Snowflake,
  Package,
  Download,
  Share,
  PlusSquare,
  Database,
  AlertCircle,
  Sprout,
  Layers,
  Scale,
  FileText,
  Boxes,
  ShoppingCart,
  Cylinder,
  FlaskConical
} from 'lucide-react';
import { translations } from '../i18n';
import { Language, UserProfile } from '../types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import ConnectionStatus from './ConnectionStatus';
import DisplayScaleWidget from './DisplayScaleWidget';
import { useDisplay } from '../contexts/DisplayContext';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface LayoutProps {
  children: React.ReactNode;
  lang: Language;
  setLang: (lang: Language) => void;
  isDark: boolean;
  setIsDark: (dark: boolean) => void;
  user: UserProfile | null;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onLogout: () => void;
}

export default function Layout({ 
  children, 
  lang, 
  setLang, 
  isDark, 
  setIsDark, 
  user, 
  activeTab, 
  setActiveTab,
  onLogout
}: LayoutProps) {
  const { widthMode } = useDisplay();
  const [isDesktopMode, setIsDesktopMode] = React.useState(true);
  const [showInstallModal, setShowInstallModal] = React.useState(false);
  const [deferredPrompt, setDeferredPrompt] = React.useState<any>(null);
  const [isStandalone, setIsStandalone] = React.useState(false);
  const [hideInstallPrompt, setHideInstallPrompt] = React.useState(() => {
    return localStorage.getItem('hide_pwa_install_banner_richland') === 'true';
  });
  const [isInsideIframe, setIsInsideIframe] = React.useState(false);
  const [showFloatingMenu, setShowFloatingMenu] = React.useState(false);

  React.useEffect(() => {
    const isStandaloneMode = 
      window.matchMedia('(display-mode: standalone)').matches || 
      (navigator as any).standalone || 
      document.referrer.includes('android-app://');
    setIsStandalone(isStandaloneMode);

    setIsInsideIframe(window.self !== window.top);
  }, []);

  React.useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      setShowInstallModal(true);
    }
  };

  const t = translations[lang];
  const isRtl = lang === 'ar';

  // Detect device on mount
  React.useEffect(() => {
    const checkDevice = () => {
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 1024;
      setIsDesktopMode(!isMobile);
    };
    checkDevice();
  }, []);

  const menuItems = [
    { id: 'scaleReports', label: t.scaleReports, icon: Scale },
    { id: 'supplyTracking', label: t.supplyTracking, icon: Truck },
    { id: 'barrels', label: t.barrels, icon: Cylinder },
    { id: 'freshSupply', label: t.freshSupply, icon: Sprout },
    { id: 'purchaseOrders', label: t.purchaseOrders, icon: FileText },
    { id: 'salesOrders', label: t.salesOrders, icon: ShoppingCart },
    { id: 'sampleRequests', label: t.sampleRequests, icon: FlaskConical },
    { id: 'rawMaterialsInventory', label: t.rawMaterialsInventory, icon: Layers },
    { id: 'coldStorage', label: t.coldStorage, icon: Snowflake },
    { id: 'rawMaterial', label: t.rawMaterial, icon: Package },
    { id: 'thirdPartyProcessing', label: t.thirdPartyProcessing, icon: ClipboardList },
    { id: 'oliveStock', label: t.oliveStock, icon: Database },
    { id: 'finishedSemiFinished', label: t.finishedSemiFinished, icon: Boxes },
    { id: 'tasks', label: t.tasks, icon: CheckSquare },
    { id: 'team', label: t.team, icon: Users, roles: ['Warehouse Manager', 'Department Head', 'Supervisor', 'Admin', 'Senior Manager', 'Manager', 'Team Leader'] },
    { id: 'users', label: t.userManagement, icon: Users, roles: ['Warehouse Manager', 'Admin'] },
    { id: 'settings', label: t.settings, icon: SettingsIcon },
  ];

  const filteredMenuItems = menuItems.filter(item => {
    if (item.id === 'settings') return true;

    const userRoles = user?.roles || (user?.role ? [user.role] : []);
    const isAdminOrWHManager = userRoles.includes('Admin') || userRoles.includes('Warehouse Manager');

    if (item.roles && !item.roles.some((r: any) => userRoles.includes(r))) {
      return false;
    }

    const userPermissions = user?.permissions;

    // 1. If user has custom permissions array set (including Admin/WH Manager)
    if (Array.isArray(userPermissions) && userPermissions.length > 0) {
      if (item.id === 'finishedSemiFinished') {
        return userPermissions.includes('finishedSemiFinished') || userPermissions.includes('finishedProduct');
      }
      return userPermissions.includes(item.id);
    }

    // 2. Default fallback if permissions array is not set: Admin/WH Manager gets all allowed pages
    if (isAdminOrWHManager) return true;

    return false;
  });

  // Navigation groups: the rail shows the 17 pages in five groups so they can be scanned
  const navGroups: { label: string; ids: string[] }[] = [
    { label: isRtl ? 'العمليات اليومية' : 'Daily operations', ids: ['scaleReports', 'supplyTracking', 'barrels', 'freshSupply', 'coldStorage'] },
    { label: isRtl ? 'الطلبات' : 'Orders', ids: ['purchaseOrders', 'salesOrders', 'sampleRequests'] },
    { label: isRtl ? 'المخزون والتصنيع' : 'Stock and processing', ids: ['rawMaterialsInventory', 'rawMaterial', 'oliveStock', 'finishedSemiFinished', 'thirdPartyProcessing'] },
    { label: isRtl ? 'العمل' : 'Work', ids: ['tasks', 'team'] },
    { label: isRtl ? 'الإدارة' : 'Administration', ids: ['users', 'settings'] },
  ];
  const groupedMenu = navGroups
    .map(g => ({ label: g.label, items: g.ids.map(id => filteredMenuItems.find(m => m.id === id)).filter(Boolean) as typeof filteredMenuItems }))
    .filter(g => g.items.length > 0);
  // Anything not placed in a group still appears, so new pages are never hidden
  const placedIds = new Set(navGroups.flatMap(g => g.ids));
  const ungrouped = filteredMenuItems.filter(m => !placedIds.has(m.id));
  if (ungrouped.length > 0) groupedMenu.push({ label: isRtl ? 'أخرى' : 'More', items: ungrouped });

  const initials = (user?.displayName || user?.username || '؟').trim().slice(0, 1).toUpperCase();
  const logoImg = (cls: string) => (
    <img
      src="/logo.png"
      alt="Rich Land"
      className={cls}
      onError={(e) => {
        (e.target as HTMLImageElement).src = 'https://i.postimg.cc/1XRRDjGB/1643207840139.jpg';
      }}
    />
  );

  return (
    <div className={cn(
      "min-h-screen flex transition-colors duration-300",
      isDark ? "dark text-zinc-50" : "text-zinc-900",
      isRtl ? "font-sans text-right" : "font-sans text-left",
      !isDesktopMode && "flex-col"
    )} dir={isRtl ? 'rtl' : 'ltr'}>

      {/* Side rail (desktop): logo, grouped pages, signed-in user */}
      {activeTab !== 'kpis' && isDesktopMode && (
        <aside className="hidden lg:flex fixed top-0 bottom-0 start-0 z-40 w-60 flex-col bg-white dark:bg-zinc-900 border-e border-zinc-200 dark:border-zinc-800">
          <div className="h-16 shrink-0 flex items-center justify-center px-4 border-b border-zinc-200 dark:border-zinc-800">
            <div className="rounded-xl dark:bg-white dark:px-2 dark:py-1 select-none">
              {logoImg("h-10 w-auto object-contain max-w-[180px] mix-blend-multiply")}
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label={isRtl ? 'صفحات التطبيق' : 'App pages'}>
            {groupedMenu.map((group) => (
              <div key={group.label}>
                <p className="px-3 mb-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-600">{group.label}</p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          "relative w-full flex items-center gap-3 ps-3 pe-3 py-2 rounded-xl text-[13px] transition-colors text-start",
                          active
                            ? "bg-emerald-600/10 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300 font-bold"
                            : "text-zinc-600 dark:text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-200 font-medium"
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="rail-indicator"
                            className="absolute start-0 top-1.5 bottom-1.5 w-1 rounded-full bg-lime-500"
                          />
                        )}
                        <item.icon size={17} className={cn("shrink-0", active ? "text-emerald-600 dark:text-emerald-300" : "")} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {user && (
            <div className="shrink-0 p-3 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-3 p-2">
                <div className="w-9 h-9 shrink-0 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold text-sm">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold truncate text-zinc-900 dark:text-zinc-50">{user.displayName || user.username}</p>
                  {user.role && <p className="text-[11px] truncate text-zinc-500 dark:text-zinc-600">{user.role}</p>}
                </div>
                <button
                  onClick={onLogout}
                  title={isRtl ? 'تسجيل الخروج' : 'Log out'}
                  aria-label={isRtl ? 'تسجيل الخروج' : 'Log out'}
                  className="p-2 rounded-xl text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                >
                  <LogOut size={17} />
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Top bar */}
      {activeTab !== 'kpis' && (
        <div className={cn(
          "fixed top-0 end-0 start-0 z-50 flex items-center justify-between px-4 h-14 bg-white/90 dark:bg-zinc-900/90 border-b border-zinc-200 dark:border-zinc-800 backdrop-blur-md",
          isDesktopMode && "lg:start-60"
        )}>

          {/* Connection status */}
          <div className="flex items-center gap-3 shrink-0 z-10">
            <ConnectionStatus username={user?.displayName || user?.username} />
          </div>

          {/* Logo: only when there is no side rail */}
          <div className={cn(
            "absolute left-1/2 -translate-x-1/2 flex items-center justify-center z-0 scale-95 sm:scale-100",
            isDesktopMode && "lg:hidden"
          )}>
            <div className="bg-white px-2.5 py-1 rounded-xl border border-zinc-200 flex items-center justify-center select-none">
              {logoImg("h-9 w-auto object-contain max-w-[200px] mix-blend-multiply")}
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 z-10">
            <DisplayScaleWidget isRtl={isRtl} />

            <button
              onClick={() => setIsDark(!isDark)}
              title={isDark ? (isRtl ? 'التبديل إلى الوضع النهاري' : 'Switch to light mode') : (isRtl ? 'التبديل إلى الوضع الليلي' : 'Switch to dark mode')}
              aria-label={isDark ? (isRtl ? 'التبديل إلى الوضع النهاري' : 'Switch to light mode') : (isRtl ? 'التبديل إلى الوضع الليلي' : 'Switch to dark mode')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-zinc-700 dark:text-zinc-300 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 transition-colors font-semibold text-xs cursor-pointer select-none active:scale-95"
            >
              {isDark ? (
                <>
                  <Sun size={16} className="text-amber-500" />
                  <span className="hidden md:inline">{isRtl ? 'نهاري' : 'Light'}</span>
                </>
              ) : (
                <>
                  <Moon size={16} className="text-emerald-700" />
                  <span className="hidden md:inline">{isRtl ? 'ليلي' : 'Dark'}</span>
                </>
              )}
            </button>

            <button
              onClick={() => setIsDesktopMode(!isDesktopMode)}
              title={isDesktopMode ? (isRtl ? 'وضع الهاتف' : 'Mobile mode') : (isRtl ? 'وضع الكمبيوتر' : 'Desktop mode')}
              aria-label={isDesktopMode ? (isRtl ? 'وضع الهاتف' : 'Mobile mode') : (isRtl ? 'وضع الكمبيوتر' : 'Desktop mode')}
              className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 transition-colors"
            >
              {isDesktopMode ? <Smartphone size={18} /> : <Monitor size={18} />}
            </button>
            {!isStandalone && (
              <button
                onClick={handleInstall}
                title={isRtl ? 'تثبيت التطبيق على جهازك' : 'Install the app on your device'}
                aria-label={isRtl ? 'تثبيت التطبيق' : 'Install the app'}
                className="p-2 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-400/10 text-emerald-700 dark:text-emerald-300 transition-colors flex items-center justify-center relative"
              >
                <Download size={18} />
                <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-lime-500" />
              </button>
            )}
            {user && (
              <button
                onClick={onLogout}
                title={isRtl ? 'تسجيل الخروج' : 'Log out'}
                aria-label={isRtl ? 'تسجيل الخروج' : 'Log out'}
                className={cn(
                  "p-2 rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 text-red-600 dark:text-red-400 transition-colors",
                  isDesktopMode && "lg:hidden"
                )}
              >
                <LogOut size={18} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom navigation (phones and mobile mode) */}
      {activeTab !== 'kpis' && (
        <div className={cn(
          "fixed bottom-0 start-0 end-0 z-50 h-16 bg-white/95 dark:bg-zinc-900/95 border-t border-zinc-200 dark:border-zinc-800 backdrop-blur-md flex items-center overflow-x-auto scrollbar-none px-2 select-none",
          isDesktopMode && "lg:hidden"
        )}>
          <div className="flex items-center gap-1 md:gap-2 min-w-max mx-auto">
            {filteredMenuItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                aria-current={activeTab === item.id ? 'page' : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-xl transition-colors duration-200 shrink-0",
                  activeTab === item.id
                    ? "text-emerald-700 dark:text-emerald-300 bg-emerald-600/10 dark:bg-emerald-400/10"
                    : "text-zinc-500 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/60"
                )}
              >
                <item.icon size={17} />
                <span className="text-[10px] md:text-xs font-semibold whitespace-nowrap">{item.label}</span>
                {activeTab === item.id && (
                  <motion.div
                    layoutId="bottom-nav-indicator"
                    className="absolute -top-1 left-3 right-3 h-1 bg-lime-500 rounded-full"
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className={cn(
        "flex-1 min-h-screen w-full transition-all duration-200",
        activeTab === 'kpis' ? "pt-0" : "pt-14",
        activeTab !== 'kpis' && (isDesktopMode ? "pb-16 lg:pb-0 lg:ps-60" : "pb-16")
      )}>
        <div className={cn(
          widthMode === 'ultra' ? "max-w-[1850px] mx-auto w-full" :
          widthMode === 'standard' ? "max-w-[1440px] mx-auto w-full" :
          widthMode === 'compact' ? "max-w-[1100px] mx-auto w-full" :
          "w-full",
          activeTab === 'kpis' ? "p-0" : "p-4 md:p-6"
        )}>
          {/* Subtle PWA Notice banner */}
          {!isStandalone && !hideInstallPrompt && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 p-3 px-4 rounded-2xl bg-emerald-600/8 dark:bg-emerald-400/8 border border-emerald-600/20 dark:border-emerald-400/20 text-right flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-semibold"
              dir="rtl"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex rounded-full h-2 w-2 bg-lime-500" />
                  <span className="text-emerald-800 dark:text-emerald-400">
                    {isRtl 
                      ? "تنبيه: لتجربة أسرع وسلسلة والعمل بوضع عدم الاتصال، يرجى تثبيت التطبيق على جهازك."
                      : "Notice: For the fastest app experience and offline access, please install the app on your device."}
                  </span>
                </div>
                {isInsideIframe && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                    {isRtl 
                      ? "(يرجى الفتح في نافذة جديدة للتثبيت)"
                      : "(Open in a new window to install)"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button 
                  onClick={handleInstall}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                >
                  <Download size={11} />
                  <span>{isRtl ? "تثبيت الآن" : "Install Now"}</span>
                </button>
                <button
                  onClick={() => {
                    localStorage.setItem('hide_pwa_install_banner_richland', 'true');
                    setHideInstallPrompt(true);
                  }}
                  className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 text-[11px] font-bold px-1.5 py-1"
                >
                  {isRtl ? "تجاهل" : "Dismiss"}
                </button>
              </div>
            </motion.div>
          )}

          {children}
        </div>
      </main>

      {/* Floating Menu Button for TV/KPI Mode */}
      {activeTab === 'kpis' && (
        <div className="fixed bottom-6 right-6 z-[10000] flex flex-col items-end gap-2" dir={isRtl ? 'rtl' : 'ltr'}>
          {showFloatingMenu && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              className={cn(
                "p-3 rounded-3xl border shadow-2xl flex flex-col gap-1 max-h-[70vh] overflow-y-auto w-64 backdrop-blur-md mb-2",
                isDark ? "bg-zinc-900/95 border-zinc-800 text-zinc-100" : "bg-white/95 border-zinc-200 text-zinc-900"
              )}
            >
              <div className="px-3 py-2 border-b border-zinc-200/50 dark:border-zinc-800/50 flex items-center justify-between mb-1">
                <span className="font-extrabold text-xs text-emerald-600 dark:text-emerald-400">
                  {isRtl ? 'قائمة الصفحات' : 'App Pages'}
                </span>
                <span className="text-[10px] text-zinc-400">Rich Land</span>
              </div>
              {filteredMenuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setShowFloatingMenu(false);
                  }}
                  className={cn(
                    "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-right w-full",
                    activeTab === item.id 
                      ? "bg-emerald-600 text-white" 
                      : isDark 
                        ? "hover:bg-zinc-800 text-zinc-300 hover:text-white" 
                        : "hover:bg-zinc-100 text-zinc-700 hover:text-black"
                  )}
                >
                  <item.icon size={16} />
                  <span>{item.label}</span>
                </button>
              ))}
              <div className="h-px bg-zinc-200/50 dark:bg-zinc-800/50 my-1" />
              {user && (
                <button
                  onClick={onLogout}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-right text-red-500 hover:bg-red-500/10 w-full"
                >
                  <LogOut size={16} />
                  <span>{isRtl ? 'تسجيل الخروج' : 'Log Out'}</span>
                </button>
              )}
            </motion.div>
          )}
          <button
            onClick={() => setShowFloatingMenu(!showFloatingMenu)}
            title={isRtl ? 'القائمة الرئيسية' : 'Main Menu'}
            className="p-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-xl transition-all duration-300 active:scale-95 flex items-center justify-center cursor-pointer"
          >
            {showFloatingMenu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      )}

      {/* Install Modal */}
      {showInstallModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={() => setShowInstallModal(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="relative w-full max-w-sm bg-white dark:bg-zinc-900 rounded-3xl p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800"
          >
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold">{lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</h3>
              <button onClick={() => setShowInstallModal(false)} className="text-zinc-400 hover:text-zinc-600">
                <X size={24} />
              </button>
            </div>

            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
                <h4 className="font-bold mb-2 flex items-center gap-2">
                  <Smartphone size={18} className="text-emerald-600" />
                  {lang === 'ar' ? 'لمستخدمي آيفون (Safari)' : 'For iPhone Users (Safari)'}
                </h4>
                <ol className="text-sm text-zinc-600 dark:text-zinc-400 space-y-2 list-decimal list-inside">
                  <li>{lang === 'ar' ? 'اضغط على زر "مشاركة" (Share)' : 'Tap the "Share" button'} <Share size={14} className="inline mx-1" /></li>
                  <li>{lang === 'ar' ? 'اختر "إضافة إلى الشاشة الرئيسية"' : 'Select "Add to Home Screen"'} <PlusSquare size={14} className="inline mx-1" /></li>
                  <li>{lang === 'ar' ? 'اضغط على "إضافة" (Add)' : 'Tap "Add" at the top right'}</li>
                </ol>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
                <h4 className="font-bold mb-2 flex items-center gap-2">
                  <Smartphone size={18} className="text-blue-500" />
                  {lang === 'ar' ? 'لمستخدمي أندرويد (Chrome)' : 'For Android Users (Chrome)'}
                </h4>
                <ol className="text-sm text-zinc-600 dark:text-zinc-400 space-y-2 list-decimal list-inside">
                  <li>{lang === 'ar' ? 'اضغط على الثلاث نقاط في الزاوية' : 'Tap the three dots menu'}</li>
                  <li>{lang === 'ar' ? 'اختر "تثبيت التطبيق"' : 'Select "Install App"'}</li>
                  <li>{lang === 'ar' ? 'أكد عملية التثبيت' : 'Confirm the installation'}</li>
                </ol>
              </div>
            </div>

            <button 
              onClick={() => setShowInstallModal(false)}
              className="w-full mt-8 py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition-colors"
            >
              {lang === 'ar' ? 'حسناً، فهمت' : 'Got it!'}
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
