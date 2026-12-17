import React from 'react';
import { HappyMartLogo, Icon } from './UiPrimitives';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred while rendering Happy Mart.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Happy Mart boundary error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-light-surface-container-low flex items-center justify-center p-gutter-xl">
        <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-xl p-gutter-xl flex flex-col items-center text-center gap-gutter-md shadow-sm">
          <HappyMartLogo size="lg" />
          <div className="w-10 h-10 rounded-full bg-light-error-container text-light-error flex items-center justify-center">
            <Icon name="error" className="text-[22px]" />
          </div>
          <h1 className="font-headline text-headline-sm text-light-on-surface">
            Something went wrong
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="bg-light-primary text-light-on-primary px-gutter-xl py-gutter-md rounded-md font-label text-label-lg hover:opacity-90"
          >
            Reload Happy Mart
          </button>
        </div>
      </div>
    );
  }
}
