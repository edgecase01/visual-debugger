import React, { useState, useCallback } from 'react';
import CodeEditor from './components/CodeEditor';
import ControlBar from './components/ControlBar';
import StackPanel from './components/StackPanel';
import HeapPanel from './components/HeapPanel';
import OutputPanel from './components/OutputPanel';
import ErrorPanel from './components/ErrorPanel';
import StepInfo from './components/StepInfo';
import './App.css';

const SAMPLE_CODE = `#include <iostream>
using namespace std;

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    int x = 5;
    int result = factorial(x);
    cout << "factorial(" << x << ") = " << result << endl;

    // Dynamic memory
    int* arr = new int[3];
    arr[0] = 10;
    arr[1] = 20;
    arr[2] = 30;

    for (int i = 0; i < 3; i++) {
        cout << "arr[" << i << "] = " << arr[i] << endl;
    }

    delete[] arr;
    return 0;
}`;

export default function App() {
  const [code, setCode] = useState(SAMPLE_CODE);
  const [sessionId, setSessionId] = useState(null);
  const [steps, setSteps] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | compiling | ready | running
  const [errors, setErrors] = useState([]);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [autoTimer, setAutoTimer] = useState(null);

  const currentState = steps[currentStep] || null;

  // ── Compile ──────────────────────────────────────────────────────────────────
  const handleCompile = useCallback(async () => {
    setStatus('compiling');
    setErrors([]);
    setSteps([]);
    setCurrentStep(0);
    setSessionId(null);
    stopAutoPlay();

    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();

      if (!data.success) {
        setErrors(data.errors || [{ message: data.error || 'Compilation failed' }]);
        setStatus('idle');
        return;
      }

      // Fetch all steps
      const stepsRes = await fetch(`/api/session/${data.sessionId}/all`);
      const stepsData = await stepsRes.json();

      setSessionId(data.sessionId);
      setSteps(stepsData.steps);
      setCurrentStep(0);
      setStatus('ready');
    } catch (e) {
      setErrors([{ message: 'Network error: ' + e.message }]);
      setStatus('idle');
    }
  }, [code]);

  // ── Execution controls ───────────────────────────────────────────────────────
  const stepForward = useCallback(() => {
    setCurrentStep(s => Math.min(s + 1, steps.length - 1));
  }, [steps.length]);

  const stepBackward = useCallback(() => {
    setCurrentStep(s => Math.max(s - 1, 0));
  }, []);

  const reset = useCallback(() => {
    stopAutoPlay();
    setCurrentStep(0);
  }, []);

  const jumpToEnd = useCallback(() => {
    stopAutoPlay();
    setCurrentStep(steps.length - 1);
  }, [steps.length]);

  const stopAutoPlay = useCallback(() => {
    setIsAutoPlaying(false);
    setAutoTimer(t => { if (t) clearInterval(t); return null; });
  }, []);

  const toggleAutoPlay = useCallback(() => {
    if (isAutoPlaying) {
      stopAutoPlay();
    } else {
      setIsAutoPlaying(true);
      const t = setInterval(() => {
        setCurrentStep(s => {
          if (s >= steps.length - 1) {
            clearInterval(t);
            setIsAutoPlaying(false);
            return s;
          }
          return s + 1;
        });
      }, 600);
      setAutoTimer(t);
    }
  }, [isAutoPlaying, steps.length, stopAutoPlay]);

  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        <div className="logo">
          <span className="logo-bracket">{'{'}</span>
          <span className="logo-text">Visual Debugger</span>
          <span className="logo-bracket">{'}'}</span>
        </div>
        <div className="header-meta">
          <span className="header-badge">C++ · WebAssembly</span>
          {status === 'ready' && (
            <span className="header-steps">
              {steps.length} steps recorded
            </span>
          )}
        </div>
      </header>

      {/* Main layout */}
      <div className="workspace">
        {/* Left: editor */}
        <div className="left-pane">
          <CodeEditor
            code={code}
            onChange={setCode}
            activeLine={currentState?.line}
            disabled={status === 'compiling'}
          />
          <ControlBar
            status={status}
            currentStep={currentStep}
            totalSteps={steps.length}
            isAutoPlaying={isAutoPlaying}
            onCompile={handleCompile}
            onStepForward={stepForward}
            onStepBackward={stepBackward}
            onReset={reset}
            onJumpEnd={jumpToEnd}
            onToggleAutoPlay={toggleAutoPlay}
          />
          {errors.length > 0 && <ErrorPanel errors={errors} />}
        </div>

        {/* Right: visualization */}
        <div className="right-pane">
          {currentState && (
            <StepInfo step={currentState} stepIndex={currentStep} total={steps.length} />
          )}
          <div className="viz-panels">
            <StackPanel frames={currentState?.stack || []} />
            <HeapPanel objects={currentState?.heap || []} />
          </div>
          <OutputPanel output={currentState?.output || ''} />
        </div>
      </div>
    </div>
  );
}