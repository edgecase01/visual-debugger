import React from 'react';
import './ErrorPanel.css';

export default function ErrorPanel({ errors }) {
  if (!errors || errors.length === 0) return null;
  return (
    <div className="error-panel">
      <div className="error-header">
        <span className="error-icon">✕</span>
        <span className="error-title">Compilation / Runtime Errors</span>
      </div>
      <div className="error-list">
        {errors.map((e, i) => (
          <div key={i} className="error-item">
            {e.line ? <span className="error-loc">Line {e.line}: </span> : null}
            <span className="error-msg">{e.message || String(e)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
