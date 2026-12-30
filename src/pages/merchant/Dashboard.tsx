import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { merchantApi, appsApi } from '../../lib/api';
import { Key, Activity, Package, Monitor, CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend,
  BarChart, Bar,
} from 'recharts';
import { useThemeStore } from '../../stores/theme';
import ActivationTicker, { RecentActivation } from '../../components/ActivationTicker';
import ActivationMap, { IpDistributionItem } from '../../components/ActivationMap';

interface DashboardStats {
  card_stats: { status: string; count: number }[];
  activation_trend: { date: string; count: number }[];
  device_dist: { app: string; count: number }[];
  recent_activations: RecentActivation[];
  ip_distribution: IpDistributionItem[];
}

const STATUS_LABEL: Record<string, string> = {
  unused: '未使用', active: '使用中', expired: '已过期', disabled: '已禁用',
};
const STATUS_COLOR: Record<string, string> = {
  unused: '#888899', active: '#7c6af7', expired: '#f87171', disabled: '#fbbf24',
};

type Range = 'week' | 'month' | 'year';
const RANGE_LABELS: Record<Range, string> = { week: '近7天', month: '近3月', year: '近1年' };
const RANGE_TICK_FORMAT: Record<Range, (d: string) => string> = {
  week:  (d) => d.slice(5),         // MM-DD
  month: (d) => d.slice(5),         // MM-DD（按周截断，显示周一日期）
  year:  (d) => d.slice(0, 7),      // YYYY-MM
};

export default function MerchantDashboard() {
  const [stats, setStats] = useState<DashboardStats>({
    card_stats: [],
    activation_trend: [],
    device_dist: [],
    recent_activations: [],
    ip_distribution: [],
  });
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>('week');
  const [appCount, setAppCount] = useState<number | null>(null);
  const navigate = useNavigate();
  const { theme } = useThemeStore();

  const axisColor = theme === 'dark' ? '#55556a' : '#8888a0';
  const gridColor = theme === 'dark' ? '#1e1e2e' : '#dddde8';
  const tooltipBg = theme === 'dark' ? '#111118' : '#ffffff';
  const tooltipBorder = theme === 'dark' ? '#2a2a3e' : '#c8c8da';
  const tooltipText = theme === 'dark' ? '#e8e8f0' : '#18181f';

  useEffect(() => {
    appsApi.list().then(res => { if (res.data.success) setAppCount((res.data.data || []).length); }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    merchantApi.dashboardStats(range)
      .then(res => { if (res.data.success) setStats(res.data.data); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [range]);

  const totalCards = stats.card_stats.reduce((s, c) => s + c.count, 0);
  const activeCards = stats.card_stats.find(c => c.status === 'active')?.count ?? 0;
  const totalActivations = stats.activation_trend.reduce((s, c) => s + c.count, 0);
  const totalDevices = stats.device_dist.reduce((s, c) => s + c.count, 0);

  // 常驻上手清单：已完成 / 未完成由真实数据推导，全部完成后整卡消失
  const activatedEver = (activeCards ?? 0) + (stats.card_stats.find(c => c.status === 'expired')?.count ?? 0);
  const setupSteps = [
    { label: '创建应用', desc: '拿到 API Key 接入你的软件', done: (appCount ?? 0) > 0, to: '/apps' },
    { label: '生成一批卡密', desc: '按有效期和设备数批量生成', done: totalCards > 0, to: '/cards' },
    { label: '完成首次激活', desc: '按 API 文档示例验证卡密可用', done: activatedEver > 0, to: '/api-docs' },
  ];
  const setupDone = setupSteps.filter(s => s.done).length;

  const summaryCards = [
    { label: '卡密总数', value: totalCards, icon: <Key size={18} />, color: 'var(--accent)' },
    { label: '使用中', value: activeCards, icon: <Activity size={18} />, color: 'var(--success)' },
    { label: '近30天激活', value: totalActivations, icon: <Monitor size={18} />, color: '#f472b6' },
    { label: '绑定设备', value: totalDevices, icon: <Package size={18} />, color: 'var(--warning)' },
  ];

  const tooltipStyle = {
    background: tooltipBg,
    border: `1px solid ${tooltipBorder}`,
    borderRadius: 8,
    color: tooltipText,
    fontSize: 12,
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">控制台</h1>
          <p className="page-subtitle">欢迎使用 KamiSM 卡密管理平台</p>
        </div>
      </div>

      {/* 常驻上手清单（全部完成自动隐藏） */}
      {!loading && appCount !== null && setupDone < setupSteps.length && (
        <div className="card" style={{ marginBottom: 20, padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>快速上手</div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{setupDone} / {setupSteps.length} 已完成</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
            {setupSteps.map(st => (
              <button key={st.label} onClick={() => navigate(st.to)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: 'pointer',
                  padding: '10px 12px', borderRadius: 10,
                  background: st.done ? 'rgba(52,211,153,0.08)' : 'var(--bg-hover)',
                  border: `1px solid ${st.done ? 'rgba(52,211,153,0.35)' : 'var(--border)'}`,
                }}>
                {st.done
                  ? <CheckCircle2 size={18} color="var(--success)" />
                  : <Circle size={18} color="var(--text-muted)" />}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text)',
                    textDecoration: st.done ? 'line-through' : 'none', opacity: st.done ? 0.7 : 1 }}>{st.label}</span>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>{st.desc}</span>
                </span>
                {!st.done && <ArrowRight size={14} color="var(--accent)" />}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 概要数据 */}
      <div className="stats-grid">
        {summaryCards.map(card => (
          <div key={card.label} className="stat-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span className="stat-label">{card.label}</span>
              <span style={{ color: card.color, opacity: 0.8 }}>{card.icon}</span>
            </div>
            <div className="stat-value" style={{ color: card.color }}>{card.value}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}><span className="spinner" /></div>
      ) : (
        <div className="dashboard-charts">

          {/* 激活趋势折线图 */}
          <div className="card dashboard-chart-full">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14, letterSpacing: '-0.2px', margin: 0 }}>
                激活趋势
              </p>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['week', 'month', 'year'] as Range[]).map(r => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      border: '1px solid',
                      cursor: 'pointer',
                      background: range === r ? 'var(--accent)' : 'transparent',
                      color: range === r ? '#fff' : 'var(--text-dim)',
                      borderColor: range === r ? 'var(--accent)' : 'var(--border-light)',
                      transition: 'all 0.15s',
                    }}
                  >
                    {RANGE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>
            {stats.activation_trend.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 0' }}>
                <div className="empty-state-icon">📈</div>
                <div className="empty-state-text">暂无激活数据</div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={stats.activation_trend} margin={{ top: 4, right: 16, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: axisColor }}
                    tickFormatter={RANGE_TICK_FORMAT[range]}
                  />
                  <YAxis tick={{ fontSize: 11, fill: axisColor }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [Number(v ?? 0), '激活次数']}
                    labelFormatter={l => `日期：${l}`}
                  />
                  <Line
                    type="monotone"
                    dataKey="count"
                    stroke="var(--accent)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'var(--accent)' }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* 卡密状态饼图 */}
          <div className="card">
            <p style={{ fontWeight: 700, marginBottom: 20, color: 'var(--text)', fontSize: 14 }}>卡密使用率</p>
            {stats.card_stats.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 0' }}>
                <div className="empty-state-icon">🔑</div>
                <div className="empty-state-text">暂无卡密</div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={stats.card_stats}
                    dataKey="count"
                    nameKey="status"
                    cx="50%" cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {stats.card_stats.map((entry) => (
                      <Cell key={entry.status} fill={STATUS_COLOR[entry.status] ?? '#888'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v, _, props) => {
                      const status = (props as { payload?: { status?: string } }).payload?.status ?? '';
                      return [Number(v ?? 0), STATUS_LABEL[status] ?? status];
                    }}
                  />
                  <Legend
                    formatter={(value: string) => STATUS_LABEL[value] ?? value}
                    wrapperStyle={{ fontSize: 12, color: axisColor }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* 设备分布柱状图 */}
          <div className="card">
            <p style={{ fontWeight: 700, marginBottom: 20, color: 'var(--text)', fontSize: 14 }}>应用设备分布</p>
            {stats.device_dist.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 0' }}>
                <div className="empty-state-icon">📱</div>
                <div className="empty-state-text">暂无设备数据</div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.device_dist} margin={{ top: 4, right: 16, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis
                    dataKey="app"
                    tick={{ fontSize: 11, fill: axisColor }}
                    tickFormatter={s => s.length > 8 ? s.slice(0, 8) + '…' : s}
                  />
                  <YAxis tick={{ fontSize: 11, fill: axisColor }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [Number(v ?? 0), '绑定设备数']}
                    labelFormatter={l => `应用：${l}`}
                  />
                  <Bar dataKey="count" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* 滚屏实时激活记录 */}
          <ActivationTicker items={stats.recent_activations} />

          {/* 卡密激活地图（客户 IP 分布） */}
          <div className="card dashboard-chart-full">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14, letterSpacing: '-0.2px', margin: 0 }}>
                客户 IP 分布
              </p>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                按激活 IP 归属地（省份）聚合
              </span>
            </div>
            <ActivationMap data={stats.ip_distribution} />
          </div>

        </div>
      )}

      {/* 快速开始 */}
      <div className="card" style={{ marginTop: 20 }}>
        <p style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text)' }}>快速开始</p>
        <div style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 2 }}>
          <p>1. 前往「我的应用」创建一个应用</p>
          <p>2. 前往「卡密管理」批量生成卡密</p>
          <p>3. 在「账号设置」中查看 API Key</p>
          <p>4. 在你的软件中调用 <span className="mono" style={{ color: 'var(--accent)' }}>POST /api/v1/activate</span> 激活卡密</p>
          <p>5. 每次软件启动时调用 <span className="mono" style={{ color: 'var(--accent)' }}>POST /api/v1/verify</span> 验证卡密</p>
        </div>
      </div>
    </div>
  );
}
