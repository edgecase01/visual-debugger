import React from 'react';
import './StackPanel.css';

function formatValue(v) {
  if (v === null) return 'nullptr';
  if (v === undefined) return '?';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string' && v.startsWith('heap_')) return `0x${v.slice(5).padStart(4, '0')}`;
  if (typeof v === 'string' && v.length > 20) return `"${v.slice(0, 18)}…"`;
  if (typeof v === 'string') return `"${v}"`;
  if (Array.isArray(v)) return `[${v.map(formatValue).join(', ')}]`;
  if (typeof v === 'number') {
    return Number.isInteger(v) ? String(v) : v.toFixed(4);
  }
  return String(v);
}

function VarRow({ variable }) {
  const isPtr = variable.isPtr || variable.heapRef;
  const isArr = Array.isArray(variable.value);

  return (
    <div className={`var-row ${isPtr ? 'var-ptr' : ''} ${isArr ? 'var-arr' : ''}`}>
      <span className="var-type">{variable.type}</span>
      <span className="var-name">{variable.name}</span>
      <span className="var-eq">=</span>
      <span className={`var-value ${isPtr ? 'var-value-ptr' : ''}`}>
        {formatValue(variable.value)}
      </span>
      {variable.heapRef && (
        <span className="var-heap-tag">→ heap</span>
      )}
    </div>
  );
}

function StackFrame({ frame, index, total }) {
  const isTop = index === total - 1;
  return (
    <div className={`stack-frame ${isTop ? 'stack-frame-active' : ''}`}>
      <div className="frame-header">
        <span className="frame-arrow">{'>'}</span>
        <span className="frame-name">{frame.name}</span>
        <span className="frame-line">:{frame.line}</span>
        {isTop && <span className="frame-badge">active</span>}
      </div>
      <div className="frame-vars">
        {frame.vars.length === 0 ? (
          <div className="frame-empty">— no locals —</div>
        ) : (
          frame.vars.map((v, i) => <VarRow key={i} variable={v} />)
        )}
      </div>
    </div>
  );
}

export default function StackPanel({ frames }) {
  return (
    <div className="panel">
      <div className="panel-header" style={{ borderLeft: '3px solid var(--accent3)' }}>
        <div className="panel-dot" style={{ background: 'var(--accent3)' }} />
        <span className="panel-title">Stack Memory</span>
        <span className="panel-count">{frames.length} frame{frames.length !== 1 ? 's' : ''}</span>
      </div>
      <div className="panel-body">
        {frames.length === 0 ? (
          <div className="empty-state">No active stack frames</div>
        ) : (
          // Render from bottom to top (innermost last → top of visual)
          [...frames].reverse().map((f, i) => (
            <StackFrame key={f.name + i} frame={f} index={frames.length - 1 - i} total={frames.length} />
          ))
        )}
      </div>
    </div>
  );
}
