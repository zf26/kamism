import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './stores/auth';
import { applyStoredTheme } from './stores/theme';
import { lazy, Suspense } from 'react';
import Layout from './components/Layout';
import ConfirmDialog from './components/ConfirmDialog';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ResetPassword from './pages/auth/ResetPassword';
import OAuthCallback from './pages/auth/OAuthCallback';

// 立即同步主题，避免首屏闪烁
applyStoredTheme();

// 其余页面懒加载
const AdminDashboard    = lazy(() => import('./pages/admin/Dashboard'));
const Merchants         = lazy(() => import('./pages/admin/Merchants'));
const PlanConfigs       = lazy(() => import('./pages/admin/PlanConfigs'));
const RedeemCodes       = lazy(() => import('./pages/admin/RedeemCodes'));
const AdminMessages     = lazy(() => import('./pages/admin/Messages'));
const OAuthSettings     = lazy(() => import('./pages/admin/OAuthSettings'));
const PaymentSettings   = lazy(() => import('./pages/admin/PaymentSettings'));
const AdminOrders       = lazy(() => import('./pages/admin/AdminOrders'));
const AuditLogs         = lazy(() => import('./pages/admin/AuditLogs'));
const AdminSettings     = lazy(() => import('./pages/admin/Settings'));
const MerchantDashboard = lazy(() => import('./pages/merchant/Dashboard'));
const Apps              = lazy(() => import('./pages/merchant/Apps'));
const Cards             = lazy(() => import('./pages/merchant/Cards'));
const Activations       = lazy(() => import('./pages/merchant/Activations'));
const Settings          = lazy(() => import('./pages/merchant/Settings'));
const MerchantMessages  = lazy(() => import('./pages/merchant/Messages'));
const Blacklist         = lazy(() => import('./pages/merchant/Blacklist'));
const Agents            = lazy(() => import('./pages/merchant/Agents'));
const ApiDocs           = lazy(() => import('./pages/merchant/ApiDocs'));
const Upgrade           = lazy(() => import('./pages/merchant/Upgrade'));
const ApkShield         = lazy(() => import('./pages/merchant/ApkShield'));
const ExeShield         = lazy(() => import('./pages/merchant/ExeShield'));

const PageFallback = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--bg)' }}>
    <span className="spinner" />
  </div>
);

function RequireAuth({ children, role }: { children: React.ReactNode; role?: string }) {
  const { token, role: userRole } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  if (role && userRole !== role) {
    return <Navigate to={userRole === 'admin' ? '/admin/dashboard' : '/dashboard'} replace />;
  }
  return <>{children}</>;
}

// key={pageKey} 让每次路由切换时页面组件完全卸载重挂载
// 确保 loading=true + data=[] 初始状态，骨架屏正确显示，不复用旧状态
function AppRoutes() {
  const { role } = useAuthStore();
  const location = useLocation();
  const pageKey = location.pathname;

  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: 'var(--bg-card)',
            color: 'var(--text)',
            border: '1px solid var(--border-light)',
            fontFamily: 'var(--sans)',
            fontSize: '13px',
          },
          success: { iconTheme: { primary: 'var(--success)', secondary: 'var(--bg-card)' } },
          error:   { iconTheme: { primary: 'var(--danger)',  secondary: 'var(--bg-card)' } },
        }}
      />
      <ConfirmDialog />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public */}
          <Route path="/login"          element={<Login />} />
          <Route path="/register"       element={<Register />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/oauth/callback" element={<OAuthCallback />} />

          {/* Admin */}
          <Route path="/admin/dashboard"    element={<RequireAuth role="admin"><Layout><AdminDashboard    key={pageKey} /></Layout></RequireAuth>} />
          {/* /admin/api-docs 已移除：它依赖的 admins.api_key 列从未存在，且没有菜单入口 */}
          <Route path="/admin/merchants"    element={<RequireAuth role="admin"><Layout><Merchants         key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/plan-configs" element={<RequireAuth role="admin"><Layout><PlanConfigs       key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/redeem-codes"  element={<RequireAuth role="admin"><Layout><RedeemCodes       key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/messages"     element={<RequireAuth role="admin"><Layout><AdminMessages     key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/oauth"        element={<RequireAuth role="admin"><Layout><OAuthSettings     key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/payment"       element={<RequireAuth role="admin"><Layout><PaymentSettings   key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/orders"       element={<RequireAuth role="admin"><Layout><AdminOrders       key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/audit-logs"   element={<RequireAuth role="admin"><Layout><AuditLogs         key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/admin/settings"     element={<RequireAuth role="admin"><Layout><AdminSettings     key={pageKey} /></Layout></RequireAuth>} />

          {/* Merchant */}
          <Route path="/dashboard"   element={<RequireAuth role="merchant"><Layout><MerchantDashboard key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/apps"        element={<RequireAuth role="merchant"><Layout><Apps              key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/cards"       element={<RequireAuth role="merchant"><Layout><Cards             key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/activations" element={<RequireAuth role="merchant"><Layout><Activations       key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/settings"    element={<RequireAuth role="merchant"><Layout><Settings          key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/messages"    element={<RequireAuth role="merchant"><Layout><MerchantMessages  key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/blacklist"   element={<RequireAuth role="merchant"><Layout><Blacklist          key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/agents"      element={<RequireAuth role="merchant"><Layout><Agents             key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/api-docs"    element={<RequireAuth role="merchant"><Layout><ApiDocs            key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/upgrade"     element={<RequireAuth role="merchant"><Layout><Upgrade            key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/apk-shield" element={<RequireAuth role="merchant"><Layout><ApkShield          key={pageKey} /></Layout></RequireAuth>} />
          <Route path="/exe-shield" element={<RequireAuth role="merchant"><Layout><ExeShield          key={pageKey} /></Layout></RequireAuth>} />

          {/* Default */}
          <Route path="/"  element={<Navigate to={role === 'admin' ? '/admin/dashboard' : role === 'merchant' ? '/dashboard' : '/login'} replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  // basename 跟随 Vite 的 base（VITE_BASE），子路径部署时无需再改这里
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppRoutes />
    </BrowserRouter>
  );
}
