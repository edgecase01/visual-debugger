import React from 'react';
import './HeapPanel.css';

function formatVal(v) {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return `"${v}"`;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3);
  return String(v);
}

function HeapObject({ obj }) {
  const isArray = obj.size > 1;
  const addrStr = `0x${obj.id.replace('heap_', '').padStart(4, '0')}`;

  return (
    <div className="heap-object">
      <div className="heap-obj-header">
        <span className="heap-addr">{addrStr}</span>
        <span className="heap-type">{obj.type}{isArray ? `[${obj.size}]` : '*'}</span>
        {isArray && <span className="heap-size-badge">{obj.size} cells</span>}
      </div>
      <div className="heap-cells">
        {obj.values.map((v, i) => (
          <div key={i} className="heap-cell">
            {isArray && <span className="heap-cell-idx">[{i}]</span>}
            <span className="heap-cell-val">{formatVal(v)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HeapPanel({ objects }) {
  return (
    <div className="panel">
      <div className="panel-header" style={{ borderLeft: '3px solid var(--accent2)' }}>
        <div className="panel-dot" style={{ background: 'var(--accent2)' }} />
        <span className="panel-title">Heap Memory</span>
        <span className="panel-count">{objects.length} object{objects.length !== 1 ? 's' : ''}</span>
      </div>
      <div className="panel-body">
        {objects.length === 0 ? (
          <div className="empty-state">No heap allocations</div>
        ) : (
          objects.map(obj => <HeapObject key={obj.id} obj={obj} />)
        )}
      </div>
    </div>
  );
}
