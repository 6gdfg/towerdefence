import { Play, Plus, X } from 'lucide-react';
import type { EndlessCloudSave } from '../../shared/endlessSave';

type Props = { save: EndlessCloudSave; busy: boolean; error: string | null; onResume: () => void; onNew: () => void; onCancel: () => void };

export default function EndlessSaveModal({ save, busy, error, onResume, onNew, onCancel }: Props) {
  const state = save.compatible === false ? null : save.snapshot?.state;
  return <div className="modal-backdrop" style={{ zIndex: 1250 }}>
    <section className="glass-panel modal-panel" role="dialog" aria-modal="true" aria-labelledby="endless-save-title">
      <h2 id="endless-save-title">发现无尽存档</h2>
      <p>是否继续上次的挑战？开始新局将替换原存档。</p>
      <p>{state ? `已击退 ${state.wavesCleared} 波 · 生命 ${state.lives} · 阳光 ${state.gold}` : '旧版本存档'}</p>
      <p>保存时间：{new Date(save.savedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}</p>
      {save.compatible === false && <p role="alert">存档版本不兼容，请开始新的一局。</p>}
      {error && <p className="update-announcement-error" role="alert">{error}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button className="action-button primary" disabled={busy || save.compatible === false} onClick={onResume}><Play size={18} />{busy ? '读取中...' : '继续挑战'}</button>
        <button className="action-button" disabled={busy} onClick={onNew}><Plus size={18} />开始新局</button>
        <button className="action-button" disabled={busy} onClick={onCancel}><X size={18} />取消</button>
      </div>
    </section>
  </div>;
}
