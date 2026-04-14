import React from 'react';
import './ControlBar.css';

export default function ControlBar({
  status, currentStep, totalSteps, isAutoPlaying,
  onCompile, onStepForward, onStepBackward, onReset, onJumpEnd, onToggleAutoPlay,
}) {
  const isReady = status === 'ready';
  const isCompiling = status === 'compiling';
  const progress = totalSteps > 0 ? ((currentStep + 1) / totalSteps) * 100 : 0;

  return (
    <div className="control-bar">
      {/* Compile button */}
      <button
        className={`btn btn-compile ${isCompiling ? 'btn-loading' : ''}`}
        onClick={onCompile}
        disabled={isCompiling}
      >
        {isCompiling ? '⟳ Compiling…' : '▶ Run & Debug'}
      </button>

      {/* Step controls */}
      <div className="step-controls">
        <button
          className="btn btn-icon"
          onClick={onReset}
          disabled={!isReady || currentStep === 0}
          title="Reset to start"
        >⏮</button>
        <button
          className="btn btn-icon"
          onClick={onStepBackward}
          disabled={!isReady || currentStep === 0}
          title="Step back"
        >◀</button>
        <button
          className={`btn btn-icon btn-play ${isAutoPlaying ? 'btn-pause' : ''}`}
          onClick={onToggleAutoPlay}
          disabled={!isReady}
          title={isAutoPlaying ? 'Pause' : 'Auto-play'}
        >
          {isAutoPlaying ? '⏸' : '⏵'}
        </button>
        <button
          className="btn btn-icon"
          onClick={onStepForward}
          disabled={!isReady || currentStep >= totalSteps - 1}
          title="Step forward"
        >▶</button>
        <button
          className="btn btn-icon"
          onClick={onJumpEnd}
          disabled={!isReady || currentStep >= totalSteps - 1}
          title="Jump to end"
        >⏭</button>
      </div>

      {/* Step counter */}
      {isReady && (
        <div className="step-counter">
          <span className="step-current">{currentStep + 1}</span>
          <span className="step-sep">/</span>
          <span className="step-total">{totalSteps}</span>
        </div>
      )}

      {/* Progress bar */}
      {isReady && (
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      )}
    </div>
  );
}
