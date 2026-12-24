import AuthBar from './AuthBar';

type AuthPageProps = {
  onAuthed: () => void;
  onEnterLab?: () => void;
  onEnterPlaytest?: () => void;
  onEnterEndlessPlaytest?: () => void;
};

export default function AuthPage({ onAuthed, onEnterLab, onEnterPlaytest, onEnterEndlessPlaytest }: AuthPageProps) {
  return (
    <div className="auth-layout">
      <div className="glass-panel hero-panel auth-card">
        <div className="eyebrow">Tower Defense</div>
        <h1 style={{ margin: '12px 0 18px', fontSize: 30, lineHeight: 1.12 }}>登录 / 注册</h1>
        <AuthBar variant="card" onAuthed={onAuthed} />
        {import.meta.env.DEV && onEnterPlaytest && (
          <button onClick={onEnterPlaytest} className="action-button primary" style={{ width: '100%', marginTop: 12 }}>
            本地试玩关卡
          </button>
        )}
        {import.meta.env.DEV && onEnterLab && (
          <button
            onClick={onEnterLab}
            className="action-button"
            style={{ width: '100%', marginTop: 12 }}
          >
            游客进入平衡实验室
          </button>
        )}
        {import.meta.env.DEV && onEnterEndlessPlaytest && (
          <button onClick={onEnterEndlessPlaytest} className="action-button" style={{ width: '100%', marginTop: 12 }}>
            本地测试无尽存档
          </button>
        )}
      </div>
    </div>
  );
}
