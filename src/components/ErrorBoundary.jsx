import { Component } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { LEDGER_STORAGE_KEY, resetDemoData } from '../lib/store.js';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error
          ? error.message
          : 'Unexpected forensic workstation runtime fault.',
    };
  }

  componentDidCatch(error, info) {
    // Keep structured error available for diagnostics without crashing DOM
    if (typeof console !== 'undefined' && console.error) {
      console.error('EvidenceChain ErrorBoundary caught fault:', error, info);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetDemo = async () => {
    try {
      localStorage.removeItem(LEDGER_STORAGE_KEY);
      await resetDemoData();
    } catch {
      // Fallback: continue to reload even if storage is locked
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="dossier-shell">
        <section
          className="panel reg-card"
          style={{
            marginTop: '48px',
            borderColor: 'var(--verdict-tampered)',
          }}
        >
          <div className="panel-header">
            <h1 className="panel-title">EVIDENCECHAIN // RECOVERY MODE</h1>
            <span className="stamp stamp--tampered">
              <ShieldAlert size={12} aria-hidden="true" />
              <span>WORKSTATION FAULT</span>
            </span>
          </div>

          <div className="panel-body" style={{ display: 'grid', gap: '16px' }}>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              An unexpected runtime error occurred. Your ledger state can be
              reloaded or restored to the verified synthetic demo baseline.
            </p>

            <div className="meta-cell">
              <div className="meta-label">Diagnostic Message</div>
              <div
                className="hash-line"
                style={{ color: 'var(--verdict-tampered)' }}
              >
                {this.state.errorMessage}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={this.handleReload}
              >
                Reload Vault
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={this.handleResetDemo}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset Demo Data</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }
}
