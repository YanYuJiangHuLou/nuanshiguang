import { useCallback, useEffect, useState } from 'react';
import {
  UtensilsCrossed,
  Sparkles,
  MessageSquareHeart,
  CalendarCog,
  BookOpen,
  BarChart3,
  SlidersHorizontal,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import type { Category, SlotDish, WeeklyMenu } from '../shared/types.ts';
import { api } from './lib/api.ts';
import { WeeklyMenuView } from './components/member/WeeklyMenuView.tsx';
import { WishPoolView } from './components/member/WishPoolView.tsx';
import { FeedbackBoxView } from './components/member/FeedbackBoxView.tsx';
import { AdminLoginModal } from './components/admin/AdminLoginModal.tsx';
import { MenuPlannerView } from './components/admin/MenuPlannerView.tsx';
import { DishLibraryView } from './components/admin/DishLibraryView.tsx';
import { AnalyticsView } from './components/admin/AnalyticsView.tsx';
import { RulesSettingsView } from './components/admin/RulesSettingsView.tsx';
import { Toast, type ToastState } from './components/ui/Toast.tsx';

type MemberTab = 'menu' | 'wishes' | 'feedback';
type AdminTab = 'planner' | 'dishes' | 'analytics' | 'rules';

export default function App() {
  const [mode, setMode] = useState<'member' | 'admin'>('member');
  const [memberTab, setMemberTab] = useState<MemberTab>('menu');
  const [adminTab, setAdminTab] = useState<AdminTab>('planner');
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const [weekStart, setWeekStart] = useState<string>('');
  const [todayWeekStart, setTodayWeekStart] = useState<string>('');
  const [todayDayOfWeek, setTodayDayOfWeek] = useState<number>(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menu, setMenu] = useState<WeeklyMenu | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = Date.now();
    setToast({ id, type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const loadBootstrap = useCallback(
    async (targetWeek?: string) => {
      setBootLoading(true);
      try {
        const res = await api.bootstrap(targetWeek);
        setWeekStart(res.week_start);
        setTodayWeekStart(res.today_week_start);
        setTodayDayOfWeek(res.today_day_of_week);
        setCategories(res.categories);
        setMenu(res.menu);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : '加载食谱数据失败');
      } finally {
        setBootLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    loadBootstrap();
    api
      .authMe()
      .then((res) => setIsAdmin(res.isAdmin))
      .catch(() => setIsAdmin(false));
  }, [loadBootstrap]);

  const handleOpenAdmin = () => {
    if (isAdmin) {
      setMode('admin');
    } else {
      setLoginOpen(true);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setIsAdmin(false);
    setMode('member');
    notify('info', '已退出管理模式');
  };

  const handleMenuDishUpdated = (
    mealSlotDishId: number,
    patch: Partial<
      Pick<
        SlotDish,
        'like_count' | 'ok_count' | 'dislike_count' | 'my_score' | 'my_comment' | 'comments'
      >
    >
  ) => {
    setMenu((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        slots: prev.slots.map((slot) => ({
          ...slot,
          dishes: slot.dishes.map((d) =>
            d.meal_slot_dish_id === mealSlotDishId ? { ...d, ...patch } : d
          ),
        })),
      };
    });
  };

  const memberTabs: { key: MemberTab; label: string; icon: typeof UtensilsCrossed }[] = [
    { key: 'menu', label: '本周食谱', icon: UtensilsCrossed },
    { key: 'wishes', label: '许愿池', icon: Sparkles },
    { key: 'feedback', label: '意见箱', icon: MessageSquareHeart },
  ];

  const adminTabs: { key: AdminTab; label: string; icon: typeof CalendarCog }[] = [
    { key: 'planner', label: '排菜编排', icon: CalendarCog },
    { key: 'dishes', label: '菜品库', icon: BookOpen },
    { key: 'analytics', label: '反馈看板', icon: BarChart3 },
    { key: 'rules', label: '系统设置', icon: SlidersHorizontal },
  ];

  return (
    <div className="min-h-screen flex flex-col safe-pb">
      <Toast toast={toast} onClose={() => setToast(null)} />

      {/* 顶部温暖导航栏 */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FAF6F0]/88 border-b border-[#EAE0D2]">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setMode('member');
              setMemberTab('menu');
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <span className="h-9 w-9 rounded-2xl bg-[#D97745] text-white flex items-center justify-center shadow-sm shadow-[#D97745]/25 shrink-0">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <div className="leading-tight min-w-0">
              <div className="text-base font-bold text-[#3B312B] truncate">暖食光</div>
              <div className="text-[11px] text-[#8D7F75] truncate">周食谱与大家的心声</div>
            </div>
          </button>

          {/* 桌面端主导航 */}
          <nav className="hidden md:flex items-center gap-1 rounded-2xl bg-[#F2EBE0] p-1">
            {mode === 'member'
              ? memberTabs.map((t) => {
                  const Icon = t.icon;
                  const active = memberTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setMemberTab(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-sm font-semibold transition cursor-pointer ${
                        active ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#73655B] hover:text-[#3B312B]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {t.label}
                    </button>
                  );
                })
              : adminTabs.map((t) => {
                  const Icon = t.icon;
                  const active = adminTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setAdminTab(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition cursor-pointer ${
                        active ? 'bg-white text-[#3B312B] shadow-sm' : 'text-[#73655B] hover:text-[#3B312B]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {t.label}
                    </button>
                  );
                })}
          </nav>

          {/* 模式切换 */}
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'admin' ? (
              <>
                <button
                  type="button"
                  onClick={() => setMode('member')}
                  className="warm-btn-secondary py-1.5 px-3 text-xs md:text-sm"
                >
                  成员视图
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-[#F3ECE2] text-[#7A6B60] hover:bg-[#FBECEB] hover:text-[#A13E3E] transition cursor-pointer"
                  title="退出管理登录"
                  aria-label="退出管理登录"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenAdmin}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3ECE2] hover:bg-[#EBDFCF] border border-[#E5D7C6] px-3 py-1.5 text-xs md:text-sm font-semibold text-[#5A4B42] transition cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-[#D97745]" />
                <span>{isAdmin ? '管理排菜' : '管理员'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 主内容区域 */}
      <main className="max-w-6xl mx-auto w-full px-4 pt-4 md:pt-6 flex-1">
        {mode === 'member' ? (
          <>
            {memberTab === 'menu' && (
              <WeeklyMenuView
                weekStart={weekStart || todayWeekStart || '2026-12-21'}
                todayWeekStart={todayWeekStart || '2026-12-21'}
                todayDayOfWeek={todayDayOfWeek}
                categories={categories}
                menu={menu}
                loading={bootLoading}
                onChangeWeek={(next) => loadBootstrap(next)}
                onMenuDishUpdated={handleMenuDishUpdated}
                onNotify={notify}
              />
            )}
            {memberTab === 'wishes' && (
              <WishPoolView categories={categories} onNotify={notify} />
            )}
            {memberTab === 'feedback' && (
              <FeedbackBoxView
                weekStart={weekStart || todayWeekStart || '2026-12-21'}
                onNotify={notify}
              />
            )}
          </>
        ) : (
          <>
            {adminTab === 'planner' && todayWeekStart && (
              <MenuPlannerView
                initialWeek={weekStart || todayWeekStart}
                todayWeekStart={todayWeekStart}
                onDataChanged={() => loadBootstrap(weekStart || todayWeekStart)}
                onNotify={notify}
              />
            )}
            {adminTab === 'dishes' && <DishLibraryView onNotify={notify} />}
            {adminTab === 'analytics' && todayWeekStart && (
              <AnalyticsView weekStart={weekStart || todayWeekStart} onNotify={notify} />
            )}
            {adminTab === 'rules' && (
              <RulesSettingsView
                onConfigChanged={() => loadBootstrap(weekStart || todayWeekStart)}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      {/* 移动端底部导航栏 */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E8DDCE] px-2 pt-1.5"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-around">
          {mode === 'member'
            ? memberTabs.map((t) => {
                const Icon = t.icon;
                const active = memberTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setMemberTab(t.key)}
                    className={`flex flex-col items-center gap-0.5 py-1 px-4 rounded-xl transition cursor-pointer ${
                      active ? 'text-[#D97745]' : 'text-[#8C7E74]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-semibold">{t.label}</span>
                  </button>
                );
              })
            : adminTabs.map((t) => {
                const Icon = t.icon;
                const active = adminTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setAdminTab(t.key)}
                    className={`flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl transition cursor-pointer ${
                      active ? 'text-[#D97745]' : 'text-[#8C7E74]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-semibold">{t.label}</span>
                  </button>
                );
              })}
        </div>
      </nav>

      <AdminLoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => {
          setIsAdmin(true);
          setLoginOpen(false);
          setMode('admin');
          notify('success', '已进入管理员模式');
        }}
      />
    </div>
  );
}
