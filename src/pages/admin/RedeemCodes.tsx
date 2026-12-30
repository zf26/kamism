import { useEffect, useState } from 'react';
import { redeemApi } from '../../lib/api';
import { RefreshCw, Copy, Ban, Plus } from 'lucide-react';
import toast from 'react-hot-toast';

interface CodeRow {
  code: string;
  days: number;
  note: string;
  created_by: string;
  created_at: string;
  used_at: string | null;
  used_by_email: string;
}

type Filter = '' | 'unused' | 'used';

export default function RedeemCodes() {
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [stats, setStats] = useState({ unused: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('');

  // 生成表单
  const [days, setDays] = useState('30');
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [lastBatch, setLastBatch] = useState<string[]>([]);

  const load = async (f: Filter = filter) => {
    setLoading(true);
    try {
      const res = await redeemApi.list({ status: f || undefined, limit: 300 });
      if (res.data.success) {
        setCodes(res.data.data?.codes ?? []);
        setStats(res.data.data?.stats ?? { unused: 0, total: 0 });
      }
    } catch {
      toast.error('加载兑换码失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(''); }, []);

  const handleGenerate = async () => {
    const d = Number(days);
    const c = Number(count);
    if (!Number.isFinite(d) || d < 1 || d > 3650) { toast.error('天数需在 1-3650 之间'); return; }
    if (!Number.isFinite(c) || c < 1 || c > 200) { toast.error('数量需在 1-200 之间'); return; }
    setGenerating(true);
    try {
      const res = await redeemApi.generate({ days: d, count: c, note: note.trim() || undefined });
      if (res.data.success) {
        const list: string[] = res.data.data?.codes ?? [];
        setLastBatch(list);
        toast.success(res.data.message || `已生成 ${list.length} 个`);
        setNote('');
        load();
      } else {
        toast.error(res.data.message || '生成失败');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? '生成失败');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (code: string) => {
    if (!window.confirm(`确认作废 ${code}？作废后该码无法再兑换。`)) return;
    try {
      const res = await redeemApi.revoke(code);
      if (res.data.success) { toast.success('已作废'); load(); }
      else toast.error(res.data.message || '作废失败');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? '作废失败');
    }
  };

  const copyText = async (text: string, label = '已复制') => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(label);
    } catch {
      toast.error('复制失败，请手动选择复制');
    }
  };

  const switchFilter = (f: Filter) => { setFilter(f); load(f); };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">兑换码</h1>
          <p className="page-subtitle">批量生成 PRO 兑换码，商户在「升级专业版」页输入即可开通 / 延长</p>
        </div>
        <button className="btn btn-ghost" onClick={() => load()}>
          <RefreshCw size={14} /> 刷新
        </button>
      </div>

      {/* 生成区 */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Plus size={15} /> 生成兑换码
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              有效天数 <span style={{ opacity: .6 }}>(pro 时长，1-3650)</span>
            </label>
            <input type="number" value={days} min={1} max={3650} onChange={e => setDays(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              生成数量 <span style={{ opacity: .6 }}>(1-200)</span>
            </label>
            <input type="number" value={count} min={1} max={200} onChange={e => setCount(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              备注 <span style={{ opacity: .6 }}>(可选，比如渠道 / 买家)</span>
            </label>
            <input type="text" value={note} maxLength={80} placeholder="如：闲鱼-年度" onChange={e => setNote(e.target.value)} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button className="btn btn-primary" onClick={handleGenerate} disabled={generating} style={{ width: '100%', justifyContent: 'center' }}>
              {generating ? <><span className="spinner" /> 生成中…</> : '批量生成'}
            </button>
          </div>
        </div>

        {lastBatch.length > 0 && (
          <div style={{ marginTop: 16, background: 'var(--bg)', border: '1px dashed var(--border)', borderRadius: 12, padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>刚生成 {lastBatch.length} 个，发之前建议立刻复制保存：</span>
              <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => copyText(lastBatch.join('\n'), '已复制全部兑换码')}>
                <Copy size={13} /> 复制全部
              </button>
            </div>
            <pre style={{
              margin: 0, fontFamily: 'monospace', fontSize: 13, lineHeight: 1.7,
              whiteSpace: 'pre-wrap', wordBreak: 'break-all', color: 'var(--text)',
            }}>
              {lastBatch.join('\n')}
            </pre>
          </div>
        )}
      </div>

      {/* 统计 + 筛选 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          共 {stats.total} 个 · 未使用 <strong style={{ color: 'var(--success)' }}>{stats.unused}</strong> · 已使用 {stats.total - stats.unused}
        </span>
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
          {([['', '全部'], ['unused', '未使用'], ['used', '已使用']] as [Filter, string][]).map(([f, label]) => (
            <button key={f} className={`btn btn-ghost`} style={{
              fontSize: 12, padding: '6px 12px',
              ...(filter === f ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}),
            }} onClick={() => switchFilter(f)}>{label}</button>
          ))}
        </div>
      </div>

      {/* 列表 */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>兑换码</th>
              <th>天数</th>
              <th>状态</th>
              <th>使用者</th>
              <th>备注</th>
              <th>创建时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}><span className="spinner" /> 加载中…</td></tr>
            ) : codes.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}>暂无兑换码，先生成一批吧</td></tr>
            ) : codes.map(c => {
              const used = !!c.used_at;
              return (
                <tr key={c.code}>
                  <td>
                    <span
                      style={{ fontFamily: 'monospace', fontSize: 12, cursor: 'pointer' }}
                      title="点击复制"
                      onClick={() => copyText(c.code, '已复制 ' + c.code)}
                    >{c.code}</span>
                  </td>
                  <td style={{ fontSize: 13 }}>{c.days} 天</td>
                  <td>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 20,
                      background: used ? 'rgba(255,255,255,0.06)' : 'rgba(16,185,129,0.12)',
                      color: used ? 'var(--text-muted)' : 'var(--success)',
                    }}>{used ? '已使用' : '未使用'}</span>
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {used ? (c.used_by_email || '—') : '—'}
                    {used && c.used_at && (
                      <div style={{ fontSize: 11, opacity: .7 }}>{new Date(c.used_at).toLocaleString('zh-CN')}</div>
                    )}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.note || '—'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {new Date(c.created_at).toLocaleString('zh-CN')}
                  </td>
                  <td>
                    {!used ? (
                      <button className="btn btn-ghost" style={{ fontSize: 12, padding: '4px 10px', color: 'var(--danger)' }} onClick={() => handleRevoke(c.code)}>
                        <Ban size={12} /> 作废
                      </button>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
