import { useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';

export type PlaytestLevels = { plants: number; elements: number };

export default function PlaytestLevelModal({ onConfirm, onBack }: { onConfirm: (levels: PlaytestLevels) => void; onBack: () => void }) {
  const [plants, setPlants] = useState('10');
  const [elements, setElements] = useState('10');
  const valid = [plants, elements].every(value => value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 1000000);
  return <div className="modal-backdrop">
    <form className="glass-panel modal-panel" role="dialog" aria-modal="true" aria-labelledby="playtest-level-title"
      onSubmit={event => { event.preventDefault(); if (valid) onConfirm({ plants: Number(plants), elements: Number(elements) }); }}>
      <h2 id="playtest-level-title">等级设置</h2>
      <div className="form-stack">
        <label>植物等级<input className="input-field" type="number" min="1" max="1000000" step="1" required
          value={plants} onChange={event => setPlants(event.target.value)} autoFocus /></label>
        <label>元素等级<input className="input-field" type="number" min="1" max="1000000" step="1" required
          value={elements} onChange={event => setElements(event.target.value)} /></label>
      </div>
      <div className="button-row" style={{ marginTop: 20 }}>
        <button className="action-button" type="button" onClick={onBack}><ArrowLeft size={18} />返回主页</button>
        <button className="action-button primary" type="submit" disabled={!valid}><Play size={18} />确定</button>
      </div>
    </form>
  </div>;
}
