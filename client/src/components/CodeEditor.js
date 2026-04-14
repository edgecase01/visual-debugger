import React, { useRef, useEffect } from 'react';
import './CodeEditor.css';

const KEYWORDS = new Set(['int','float','double','bool','char','string','void','auto',
  'if','else','while','for','return','new','delete','using','namespace','std',
  'cout','cin','endl','true','false','nullptr','const','include','class','struct',
  'public','private','static']);

function highlightLine(line) {
  // Very lightweight tokenizer for display purposes
  const tokens = [];
  const re = /(\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#\w+|[A-Za-z_]\w*|\d+\.\d+|\d+|<<|>>|[+\-*/%=<>!&|]{1,2}|[{}();,\[\].])/g;
  let last = 0;
  let m;
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) tokens.push({ text: line.slice(last, m.index), cls: '' });
    const v = m[0];
    let cls = '';
    if (v.startsWith('//')) cls = 'tok-comment';
    else if (v.startsWith('"') || v.startsWith("'")) cls = 'tok-string';
    else if (v.startsWith('#')) cls = 'tok-preproc';
    else if (KEYWORDS.has(v)) cls = 'tok-keyword';
    else if (/^\d/.test(v)) cls = 'tok-number';
    else if (/^[A-Z_]\w*$/.test(v)) cls = 'tok-type';
    tokens.push({ text: v, cls });
    last = m.index + v.length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), cls: '' });
  return tokens;
}

export default function CodeEditor({ code, onChange, activeLine, disabled }) {
  const textareaRef = useRef(null);
  const highlightRef = useRef(null);

  // Sync scroll between textarea and highlight overlay
  const syncScroll = () => {
    if (highlightRef.current && textareaRef.current) {
      highlightRef.current.scrollTop = textareaRef.current.scrollTop;
      highlightRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const lines = code.split('\n');

  return (
    <div className="code-editor">
      <div className="editor-header">
        <span className="panel-dot" style={{ background: '#ff6b35' }} />
        <span className="panel-title">C++ Source Code</span>
        {activeLine && (
          <span className="active-line-badge">line {activeLine}</span>
        )}
      </div>

      <div className="editor-body">
        {/* Line numbers */}
        <div className="line-numbers" ref={r => {
          if (r && textareaRef.current) r.scrollTop = textareaRef.current.scrollTop;
        }}>
          {lines.map((_, i) => (
            <div
              key={i}
              className={`line-num ${activeLine === i + 1 ? 'line-num-active' : ''}`}
            >
              {i + 1}
            </div>
          ))}
        </div>

        {/* Highlight overlay */}
        <div className="highlight-container">
          <div className="highlight-overlay" ref={highlightRef} aria-hidden="true">
            {lines.map((line, i) => (
              <div
                key={i}
                className={`highlight-line ${activeLine === i + 1 ? 'highlight-line-active' : ''}`}
              >
                {highlightLine(line).map((tok, j) => (
                  <span key={j} className={tok.cls}>{tok.text}</span>
                ))}
                {'\n'}
              </div>
            ))}
          </div>

          {/* Editable textarea (transparent, on top) */}
          <textarea
            ref={textareaRef}
            className="code-textarea"
            value={code}
            onChange={e => onChange(e.target.value)}
            onScroll={syncScroll}
            disabled={disabled}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
          />
        </div>
      </div>
    </div>
  );
}
