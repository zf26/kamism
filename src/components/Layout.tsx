import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { useThemeStore } from '../stores/theme';
import {
  LayoutDashboard, Package, Key, Activity, Users,
  Settings, LogOut, Shield, X, Bell, Megaphone, Sun, Moon, ShieldAlert, Network, BookOpen, CreditCard, KeyRound, Wallet, Monitor, Search,
  ScrollText, UserCog, Ticket
} from 'lucide-react';
import appIcon from '../assets/app-icon.png';
import { merchantMessagesApi } from '../lib/api';
import { useWs } from '../hooks/useWs';
import { useWsEventStore } from '../stores/wsEvent';
import OnboardingGuide from './OnboardingGuide';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?: number;
}

/** 把到期时间压成侧边栏能放下的一小段文字。
 *
 * ⚠️ 这不是装饰性提示。后端到期后走的是**异步降级** —— 先由扫描器（每 60 秒）发现到期、
 * 经消息队列交给 worker，之后才会禁用超额的应用和卡密。在此之前商户端**完全看不到**
 * 自己的到期时间（此前只有管理员端能看到），到期时功能被禁用，体感是「毫无预警地被砍」。
 * 后端 `auth.rs` / `oauth.rs` 早就返回了 `plan_expires_at`，只是前端没用起来。
 */
function planExpiryHint(plan?: string, expiresAt?: string | null): string | null {
  if (plan !== 'pro') return null;
  if (!expiresAt) return '永久';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return '已到期';
  const days = Math.floor(diffMs / 86400000);
  if (days > 0) return `剩余 ${days} 天`;
  const hours = Math.floor(diffMs / 3600000);
  return hours > 0 ? `剩余 ${hours} 小时` : '今日到期';
}

const adminPlatformNav: NavItem[] = [
  { label: '总览', path: '/admin/dashboard', icon: <LayoutDashboard size={16} /> },
  { label: '商户管理', path: '/admin/merchants', icon: <Users size={16} /> },
  { label: '套餐配置', path: '/admin/plan-configs', icon: <Settings size={16} /> },
  { label: '兑换码', path: '/admin/redeem-codes', icon: <Ticket size={16} /> },
  { label: 'OAuth2 配置', path: '/admin/oauth', icon: <KeyRound size={16} /> },
  { label: '支付配置', path: '/admin/payment', icon: <Wallet size={16} /> },
  { label: '订单管理', path: '/admin/orders', icon: <Search size={16} /> },
  { label: '消息管理', path: '/admin/messages', icon: <Megaphone size={16} /> },
  { label: '操作日志', path: '/admin/audit-logs', icon: <ScrollText size={16} /> },
  { label: '账号设置', path: '/admin/settings', icon: <UserCog size={16} /> },
];

// 商户端导航按「核心 / 安全与分发 / 帮助与账户」分组，
// 避免 12 个平级条目糊成一片，低频入口（加固、代理、风控）归到第二组。
const merchantNavGroups: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { label: '总览', path: '/dashboard', icon: <LayoutDashboard size={16} /> },
      { label: '我的应用', path: '/apps', icon: <Package size={16} /> },
      { label: '卡密管理', path: '/cards', icon: <Key size={16} /> },
      { label: '激活记录', path: '/activations', icon: <Activity size={16} /> },
    ],
  },
  {
    title: '安全与分发',
    items: [
      { label: 'APK 加固', path: '/apk-shield', icon: <Shield size={16} /> },
      { label: 'EXE 加固', path: '/exe-shield', icon: <Monitor size={16} /> },
      { label: '风控管理', path: '/blacklist', icon: <ShieldAlert size={16} /> },
      { label: '代理管理', path: '/agents',    icon: <Network size={16} /> },
    ],
  },
  {
    title: '帮助与账户',
    items: [
      { label: 'API 文档',  path: '/api-docs',  icon: <BookOpen size={16} /> },
      { label: '消息中心', path: '/messages', icon: <Bell size={16} /> },
      { label: '升级续费', path: '/upgrade', icon: <CreditCard size={16} /> },
      { label: '账号设置', path: '/settings', icon: <Settings size={16} /> },
    ],
  },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, logout } = useAuthStore();
  const expiryHint = planExpiryHint(user?.plan, user?.plan_expires_at);
  const { theme, toggle: toggleTheme } = useThemeStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [noticeQueue, setNoticeQueue] = useState<{id:string;title:string;content:string;created_at:string}[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const setLastEvent = useWsEventStore((s) => s.setLastEvent);

  // 商户端：拉取未读站内信数
  useEffect(() => {
    if (role !== 'merchant') return;
    merchantMessagesApi.unreadCount()
      .then((res) => { if (res.data.success) setUnread(res.data.data.unread); })
      .catch(() => { if (import.meta.env.DEV) console.warn('拉取未读消息失败'); });
  }, [role, location.pathname]);

  // 商户端：登录后拉取最新公告，用 localStorage 永久记录已读，只弹未读过的
  useEffect(() => {
    if (role !== 'merchant') return;
    merchantMessagesApi.listNotices({ page: 1, page_size: 5 })
      .then((res) => {
        if (!res.data.success) return;
        const shown: string[] = JSON.parse(localStorage.getItem('shown_notices') || '[]');
        const pending = (res.data.data as {id:string;title:string;content:string;created_at:string}[])
          .filter((n) => !shown.includes(n.id));
        if (pending.length > 0) setNoticeQueue(pending);
      })
      .catch(() => { if (import.meta.env.DEV) console.warn('拉取公告失败'); });
  }, [role]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // 仅商户端建立 WebSocket 连接，管理员不需要
  useWs({
    // WS 侧确认会话失效（refresh token 也换不到新令牌）时，按登出处理。
    // 不接这个回调的话，页面会停在「看起来已登录、实际永远收不到推送」的状态。
    onAuthLost: handleLogout,
    onMessage: (evt) => {
      if (role !== 'merchant') return;
      setLastEvent(evt);
      if (evt.event === 'new_message') {
        setUnread((n) => n + 1);
      }
    },
    // 管理员完全禁用 WS（-1 = 不建立初始连接）
    reconnectInterval: role === 'merchant' ? 3000 : -1,
  });

  // 商户端：首次使用引导。只在「总览」页弹出，判定「每商户每浏览器一次」。
  // 引导优先级高于公告（zIndex 1100 > 1050），首次登录时先看引导。
  useEffect(() => {
    if (role !== 'merchant') return;
    if (location.pathname !== '/dashboard') return;
    if (!user?.id) return;
    const key = `merchant_onboarded_${user.id}`;
    if (localStorage.getItem(key)) return;
    setShowOnboarding(true);
  }, [role, location.pathname, user?.id]);

  const handleOnboardingDone = () => {
    if (user?.id) localStorage.setItem(`merchant_onboarded_${user.id}`, '1');
    setShowOnboarding(false);
  };

  // 确认当前公告已读（localStorage 永久记录），弹出下一条
  const handleNoticeConfirm = () => {
    const [current, ...rest] = noticeQueue;
    if (current) {
      const shown: string[] = JSON.parse(localStorage.getItem('shown_notices') || '[]');
      localStorage.setItem('shown_notices', JSON.stringify([...shown, current.id]));
    }
    setNoticeQueue(rest);
  };

  const navGroups = role === 'admin' ? [{ items: adminPlatformNav }] : merchantNavGroups;

  const handleNav = (path: string) => {
    navigate(path);
    setSidebarOpen(false);
  };

  const SidebarContent = () => (
    <>
      {/* Logo */}
      <div style={{ padding: '0 20px 24px', borderBottom: '1px solid var(--border)', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <img
              src={appIcon}
              alt="KamiSM"
              style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover' }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: '-0.3px' }}>KamiSM</div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                {role === 'admin' ? '平台管理' : '商户控制台'}
              </div>
            </div>
          </div>
          {/* 移动端关闭按钮 */}
          <button
            onClick={() => setSidebarOpen(false)}
            style={{
              background: 'none', border: 'none', color: 'var(--text-muted)',
              cursor: 'pointer', padding: 4, borderRadius: 6,
              display: 'none',
            }}
            className="sidebar-close-btn"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '0 12px', overflowY: 'auto' }}>
        {navGroups.map((group, gi) => (
          <div key={group.title ?? gi}>
            {group.title && (
              <div style={{
                padding: '14px 12px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.8px',
                color: 'var(--text-muted)', textTransform: 'uppercase',
              }}>{group.title}</div>
            )}
            {group.items.map((item) => {
          const active = location.pathname === item.path;
          return (
            <button
              key={item.path}
              onClick={() => handleNav(item.path)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 12px', borderRadius: 8, marginBottom: 2,
                background: active ? 'var(--accent-glow)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-dim)',
                fontWeight: active ? 700 : 500, fontSize: 13,
                border: active ? '1px solid rgba(124,106,247,0.2)' : '1px solid transparent',
                textAlign: 'left', cursor: 'pointer', transition: 'all 0.15s',
              }}
              onMouseEnter={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-hover)'; }}
              onMouseLeave={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
            >
              {item.icon}
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.path === '/messages' && unread > 0 && (
                <span style={{
                  background: 'var(--accent)', color: '#fff', borderRadius: 10,
                  fontSize: 10, fontWeight: 700, padding: '1px 6px',
                  minWidth: 18, textAlign: 'center', lineHeight: '16px',
                }}>
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
          );
        })}
          </div>
        ))}
      </nav>

      {/* User info */}
      <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--accent-dim), #6d28d9)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 700, color: '#fff', flexShrink: 0,
          }}>
            {user?.username?.[0]?.toUpperCase() ?? 'U'}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.username}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              {role === 'admin' && <Shield size={10} />}
              {role === 'admin' ? '管理员' : '商户'}
              {role === 'merchant' && (
                <span style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '1px 5px',
                  borderRadius: 4,
                  letterSpacing: '0.3px',
                  background: user?.plan === 'pro' ? 'linear-gradient(135deg,var(--accent),#5a4ed1)' : 'var(--bg-hover)',
                  color: user?.plan === 'pro' ? '#fff' : 'var(--text-muted)',
                  border: user?.plan === 'pro' ? 'none' : '1px solid var(--border)',
                  lineHeight: '16px',
                }}>
                  {user?.plan === 'pro'
                    ? `⚡ 专业版${expiryHint ? ` · ${expiryHint}` : ''}`
                    : '免费版'}
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button
            className="btn btn-ghost"
            style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
            onClick={toggleTheme}
            title={theme === 'dark' ? '切换亮色' : '切换暗色'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            {theme === 'dark' ? '亮色' : '暗色'}
          </button>
          <button
            className="btn btn-ghost"
            style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
            onClick={handleLogout}
          >
            <LogOut size={13} /> 退出
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>

      {/* ── 移动端顶部 Header ── */}
      <header className="mobile-header">
        <div className="mobile-header-logo">
          <img src={appIcon} alt="KamiSM" style={{ width: 28, height: 28, borderRadius: 7 }} />
          KamiSM
        </div>
        <button className="hamburger" onClick={() => setSidebarOpen(true)} aria-label="打开菜单">
          <span /><span /><span />
        </button>
      </header>

      {/* ── 移动端遮罩 ── */}
      <div
        className={`sidebar-overlay${sidebarOpen ? ' open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* ── Sidebar ── */}
      <aside
        className={`layout-sidebar${sidebarOpen ? ' open' : ''}`}
        style={{
          width: 'var(--sidebar-w)',
          minWidth: 'var(--sidebar-w)',
          background: 'var(--bg-card)',
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 0',
          overflowY: 'auto',
        }}
      >
        <SidebarContent />
      </aside>

      {/* ── Main ── */}
      <main
        className="layout-main fade-in"
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '32px 36px',
        }}
      >
        {children}
      </main>

      {/* ── 公告弹窗（session 内每条只弹一次）── */}
      {noticeQueue.length > 0 && (        <div className="modal-overlay" style={{ zIndex: 1050 }}>
          <div className="modal" style={{ maxWidth: 640, width: '90vw' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <div style={{
                width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                background: 'rgba(124,106,247,0.12)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Megaphone size={20} style={{ color: 'var(--accent)' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.6px', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 3 }}>平台公告</div>
                <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{noticeQueue[0].title}</h2>
              </div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 16, paddingLeft: 52 }}>
              {new Date(noticeQueue[0].created_at).toLocaleString('zh-CN')}
            </div>
            <div style={{
              fontSize: 14, color: 'var(--text-dim)', lineHeight: 1.9,
              whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              marginBottom: 24, maxHeight: 360, overflowY: 'auto',
              padding: '14px 16px',
              background: 'var(--bg)',
              borderRadius: 8,
              border: '1px solid var(--border)',
            }}>
              {noticeQueue[0].content}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {noticeQueue.length > 1 ? (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>还有 {noticeQueue.length - 1} 条公告未读</span>
              ) : <span />}
              <button className="btn btn-primary" onClick={handleNoticeConfirm}>
                {noticeQueue.length > 1 ? '下一条 →' : '我已知晓'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 商户首次使用引导（每商户每浏览器一次）── */}
      {showOnboarding && <OnboardingGuide onDone={handleOnboardingDone} />}
    </div>
  );
}
