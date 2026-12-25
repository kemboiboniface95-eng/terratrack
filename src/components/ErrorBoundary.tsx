import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    isQuotaError: false,
    isPermissionError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'An unexpected error occurred.';
    const isQuotaError = raw.includes('Quota exceeded');
    const isPermissionError =
      raw.includes('Missing or insufficient permissions') ||
      raw.includes('PERMISSION_DENIED');

    let readable = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = `${parsed.operationType ?? 'Operation'} on ${parsed.path ?? 'database'} failed: ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }

    return {
      hasError: true,
      message: readable,
      isQuotaError,
      isPermissionError,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({
      hasError: false,
      message: '',
      isQuotaError: false,
      isPermissionError: false,
    });
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen bg-[#0b1117] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl bg-[#0f1722] border border-[#233043] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-950/60 border border-red-700/60 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-bold text-slate-100">
                {this.state.isQuotaError
                  ? 'Daily Firestore Quota Reached'
                  : this.state.isPermissionError
                  ? 'Access Denied by Security Rules'
                  : 'Something went wrong'}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed break-words">
                {this.state.isQuotaError
                  ? 'The free-tier daily read or write quota for this database has been reached. Quota resets at midnight Pacific.'
                  : this.state.message}
              </p>
            </div>
          </div>

          {this.state.isQuotaError && (
            <a
              href={upgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-sm text-amber-400 hover:text-amber-300 underline"
            >
              Open Firestore console to review plan and usage
            </a>
          )}

          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reload TerraTrack
          </button>
        </div>
      </div>
    );
  }
}
