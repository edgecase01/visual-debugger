import React from 'react';
import './OutputPanel.css';

export default function OutputPanel({ output }) {
  return (
    <div className="output-panel panel">
      <div className="panel-header" style={{ borderLeft: '3px solid var(--accent)' }}>
        <div className="panel-dot" style={{ background: 'var(--accent)' }} />
        <span className="panel-title">Program Output</span>
        {output && (
          <span className="output-lines">
            {output.split('\n').filter(Boolean).length} line{output.split('\n').filter(Boolean).length !== 1 ? 's' : ''}
          </span>
        )}
      </div>
      <div className="output-body">
        {!output ? (
          <div className="empty-state">No output yet</div>
        ) : (
          <pre className="output-pre">{output}</pre>
        )}
      </div>
    </div>
  );
}
