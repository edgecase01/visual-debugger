import React from 'react';
import './StepInfo.css';

export default function StepInfo({ step, stepIndex, total }) {
  return (
    <div className="step-info">
      <div className="step-info-line">
        <span className="si-label">Line</span>
        <span className="si-line-num">{step.line}</span>
        <span className="si-sep">│</span>
        <span className="si-desc">{step.description}</span>
      </div>
      <div className="step-info-progress">
        Step {stepIndex + 1} of {total}
      </div>
    </div>
  );
}
