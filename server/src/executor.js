/**
 * executor.js
 * ──────────────────────────────────────────────────────────────────────────────
 * A JavaScript-based interpreter that parses a subset of C++ and produces
 * an ordered list of execution "steps". Each step captures:
 *   - currentLine   : 1-based line number being executed
 *   - stack         : call-stack frames with local variables
 *   - heap          : heap-allocated objects (new/malloc)
 *   - output        : accumulated stdout so far
 *   - description   : human-readable description of this step
 *
 * Supported subset of C++:
 *   • Variable declarations: int, float, double, bool, char, string, auto
 *   • Arithmetic & comparison expressions
 *   • if / else-if / else
 *   • while loops (with iteration limit)
 *   • for loops
 *   • function definitions & calls (recursion supported)
 *   • cout <<
 *   • new / delete (tracked on heap)
 *   • Pointers (tracked by reference name)
 *   • Arrays (stack)
 *   • return statements
 * ──────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const MAX_STEPS = 500;
const MAX_ITERATIONS = 200;

// ── Tokeniser ──────────────────────────────────────────────────────────────────

const TOKEN_RE = /\s*(\/\/[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_]\w*|\d+\.\d+|\d+|[+\-*/%=<>!&|]{1,2}|[{}();,\[\].]|\S)\s*/g;

function tokenize(source) {
  const tokens = [];
  let m;
  TOKEN_RE.lastIndex = 0;
  // Track line numbers
  const lines = source.split('\n');
  const lineStarts = [];
  let pos = 0;
  for (const l of lines) { lineStarts.push(pos); pos += l.length + 1; }

  const re = /\/\/[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_]\w*|\d+\.\d+|\d+|[+\-*/%=<>!&|]{1,2}|[{}();,\[\].]|\S/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    const raw = match[0];
    if (raw.startsWith('//')) continue; // skip comments
    // compute line number
    let line = 1;
    for (let i = lineStarts.length - 1; i >= 0; i--) {
      if (match.index >= lineStarts[i]) { line = i + 1; break; }
    }
    tokens.push({ type: classify(raw), value: raw, line });
  }
  return tokens;
}

const KEYWORDS = new Set(['int','float','double','bool','char','string','auto','void',
  'if','else','while','for','return','new','delete','cout','cin','endl','true','false',
  'nullptr','const','struct','class','public','private','using','namespace','std','include']);

function classify(v) {
  if (KEYWORDS.has(v)) return 'keyword';
  if (/^\d+(\.\d+)?$/.test(v)) return 'number';
  if (v.startsWith('"') || v.startsWith("'")) return 'string';
  if (/^[A-Za-z_]\w*$/.test(v)) return 'identifier';
  return 'op';
}

// ── Parser → AST ──────────────────────────────────────────────────────────────

class Parser {
  constructor(tokens) {
    this.tokens = tokens.filter(t => t.type !== 'comment');
    this.pos = 0;
  }
  peek(off = 0) { return this.tokens[this.pos + off]; }
  consume() { return this.tokens[this.pos++]; }
  expect(val) {
    const t = this.consume();
    if (!t || t.value !== val) throw new Error(`Expected '${val}' but got '${t ? t.value : 'EOF'}'`);
    return t;
  }
  match(val) { if (this.peek() && this.peek().value === val) { this.consume(); return true; } return false; }

  parse() {
    // Strip #include / using namespace
    while (this.peek() && (this.peek().value === '#' || this.peek().value === 'include' || this.peek().value === 'using')) {
      while (this.peek() && this.peek().line === (this.peek().line)) {
        const t = this.consume();
        if (t.value === ';' || (this.peek() && this.peek().line > t.line)) break;
      }
    }
    const decls = [];
    while (this.pos < this.tokens.length) {
      decls.push(this.parseTopLevel());
    }
    return { type: 'Program', body: decls };
  }

  parseTopLevel() {
    // function definition: type name ( params ) { body }
    if (this.isFuncDef()) return this.parseFuncDef();
    return this.parseStatement();
  }

  isFuncDef() {
    // heuristic: type ident ( ... ) {
    let i = this.pos;
    const types = new Set(['int','float','double','bool','char','string','void','auto']);
    if (!this.tokens[i]) return false;
    if (!types.has(this.tokens[i].value) && this.tokens[i].type !== 'identifier') return false;
    i++;
    if (!this.tokens[i] || this.tokens[i].type !== 'identifier') return false;
    i++;
    if (!this.tokens[i] || this.tokens[i].value !== '(') return false;
    // scan for ) {
    let depth = 1; i++;
    while (i < this.tokens.length && depth > 0) {
      if (this.tokens[i].value === '(') depth++;
      if (this.tokens[i].value === ')') depth--;
      i++;
    }
    return this.tokens[i] && this.tokens[i].value === '{';
  }

  parseFuncDef() {
    const retType = this.consume().value;
    const name = this.consume().value;
    this.expect('(');
    const params = [];
    while (this.peek() && this.peek().value !== ')') {
      const pType = this.consume().value;
      let isPtr = false, isRef = false;
      if (this.peek() && this.peek().value === '*') { isPtr = true; this.consume(); }
      if (this.peek() && this.peek().value === '&') { isRef = true; this.consume(); }
      const pName = this.consume().value;
      // optional default / array
      params.push({ type: pType, name: pName, isPtr, isRef });
      if (this.peek() && this.peek().value === ',') this.consume();
    }
    this.expect(')');
    const line = this.peek().line;
    const body = this.parseBlock();
    return { type: 'FuncDef', name, retType, params, body, line };
  }

  parseBlock() {
    const line = this.peek() ? this.peek().line : 0;
    this.expect('{');
    const stmts = [];
    while (this.peek() && this.peek().value !== '}') {
      stmts.push(this.parseStatement());
    }
    this.expect('}');
    return { type: 'Block', body: stmts, line };
  }

  parseStatement() {
    const t = this.peek();
    if (!t) throw new Error('Unexpected end of input');

    if (t.value === '{') return this.parseBlock();
    if (t.value === 'if') return this.parseIf();
    if (t.value === 'while') return this.parseWhile();
    if (t.value === 'for') return this.parseFor();
    if (t.value === 'return') return this.parseReturn();
    if (t.value === 'delete') return this.parseDelete();
    if (t.value === 'cout') return this.parseCout();

    // Variable declaration
    const types = new Set(['int','float','double','bool','char','string','auto','const']);
    if (types.has(t.value)) return this.parseVarDecl();

    // Expression statement (assignment, function call, etc.)
    const expr = this.parseExpr();
    this.match(';');
    return { type: 'ExprStmt', expr, line: t.line };
  }

  parseVarDecl() {
    const line = this.peek().line;
    let varType = this.consume().value;
    if (varType === 'const' && this.peek()) varType = this.consume().value; // const int x
    let isPtr = false;
    if (this.peek() && this.peek().value === '*') { isPtr = true; this.consume(); }
    const name = this.consume().value;
    let init = null;
    let isArray = false;
    let arraySize = null;

    if (this.peek() && this.peek().value === '[') {
      isArray = true;
      this.consume();
      arraySize = this.parseExpr();
      this.expect(']');
      if (this.peek() && this.peek().value === '=') {
        this.consume();
        this.expect('{');
        const elements = [];
        while (this.peek() && this.peek().value !== '}') {
          elements.push(this.parseExpr());
          if (this.peek() && this.peek().value === ',') this.consume();
        }
        this.expect('}');
        init = { type: 'ArrayLiteral', elements };
      }
    } else if (this.peek() && this.peek().value === '=') {
      this.consume();
      init = this.parseExpr();
    }
    this.match(';');
    return { type: 'VarDecl', varType, name, init, isPtr, isArray, arraySize, line };
  }

  parseIf() {
    const line = this.peek().line;
    this.expect('if');
    this.expect('(');
    const test = this.parseExpr();
    this.expect(')');
    const consequent = this.parseStatement();
    let alternate = null;
    if (this.peek() && this.peek().value === 'else') {
      this.consume();
      alternate = this.parseStatement();
    }
    return { type: 'If', test, consequent, alternate, line };
  }

  parseWhile() {
    const line = this.peek().line;
    this.expect('while');
    this.expect('(');
    const test = this.parseExpr();
    this.expect(')');
    const body = this.parseStatement();
    return { type: 'While', test, body, line };
  }

  parseFor() {
    const line = this.peek().line;
    this.expect('for');
    this.expect('(');
    const init = this.peek().value !== ';' ? this.parseForInit() : null;
    this.match(';');
    const test = this.peek().value !== ';' ? this.parseExpr() : null;
    this.match(';');
    const update = this.peek().value !== ')' ? this.parseExpr() : null;
    this.expect(')');
    const body = this.parseStatement();
    return { type: 'For', init, test, update, body, line };
  }

  parseForInit() {
    const types = new Set(['int','float','double','bool','char','string','auto']);
    if (types.has(this.peek().value)) {
      const line = this.peek().line;
      const varType = this.consume().value;
      const name = this.consume().value;
      let init = null;
      if (this.peek() && this.peek().value === '=') { this.consume(); init = this.parseExpr(); }
      return { type: 'VarDecl', varType, name, init, isPtr: false, isArray: false, arraySize: null, line };
    }
    return this.parseExpr();
  }

  parseReturn() {
    const line = this.peek().line;
    this.expect('return');
    const val = this.peek() && this.peek().value !== ';' ? this.parseExpr() : null;
    this.match(';');
    return { type: 'Return', value: val, line };
  }

  parseDelete() {
    const line = this.peek().line;
    this.expect('delete');
    let isArray = false;
    if (this.peek() && this.peek().value === '[') { this.consume(); this.expect(']'); isArray = true; }
    const expr = this.parseExpr();
    this.match(';');
    return { type: 'Delete', expr, isArray, line };
  }

  parseCout() {
    const line = this.peek().line;
    this.expect('cout');
    const parts = [];
    while (this.peek() && this.peek().value === '<<') {
      this.consume();
      parts.push(this.parseExpr());
    }
    this.match(';');
    return { type: 'Cout', parts, line };
  }

  // Expression parsing with precedence
  parseExpr() { return this.parseAssign(); }

  parseAssign() {
    let left = this.parseOr();
    if (this.peek() && ['=','+=','-=','*=','/='].includes(this.peek().value)) {
      const op = this.consume().value;
      const line = this.peek() ? this.peek().line : 0;
      const right = this.parseAssign();
      return { type: 'Assign', op, left, right, line };
    }
    return left;
  }

  parseOr() {
    let left = this.parseAnd();
    while (this.peek() && this.peek().value === '||') {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseAnd() };
    }
    return left;
  }

  parseAnd() {
    let left = this.parseEquality();
    while (this.peek() && this.peek().value === '&&') {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseEquality() };
    }
    return left;
  }

  parseEquality() {
    let left = this.parseRelational();
    while (this.peek() && ['==','!='].includes(this.peek().value)) {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseRelational() };
    }
    return left;
  }

  parseRelational() {
    let left = this.parseAddSub();
    while (this.peek() && ['<','>','<=','>='].includes(this.peek().value)) {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseAddSub() };
    }
    return left;
  }

  parseAddSub() {
    let left = this.parseMulDiv();
    while (this.peek() && ['+','-'].includes(this.peek().value)) {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseMulDiv() };
    }
    return left;
  }

  parseMulDiv() {
    let left = this.parseUnary();
    while (this.peek() && ['*','/','%'].includes(this.peek().value)) {
      const op = this.consume().value;
      left = { type: 'BinOp', op, left, right: this.parseUnary() };
    }
    return left;
  }

  parseUnary() {
    if (this.peek() && this.peek().value === '!') {
      this.consume();
      return { type: 'UnaryOp', op: '!', operand: this.parseUnary() };
    }
    if (this.peek() && this.peek().value === '-') {
      this.consume();
      return { type: 'UnaryOp', op: '-', operand: this.parseUnary() };
    }
    if (this.peek() && this.peek().value === '&') {
      this.consume();
      const line = this.peek() ? this.peek().line : 0;
      return { type: 'AddressOf', operand: this.parsePostfix(), line };
    }
    if (this.peek() && this.peek().value === '*') {
      this.consume();
      return { type: 'Deref', operand: this.parseUnary() };
    }
    if (this.peek() && this.peek().value === '++') {
      const line = this.peek().line;
      this.consume();
      return { type: 'PreInc', operand: this.parsePostfix(), line };
    }
    if (this.peek() && this.peek().value === '--') {
      const line = this.peek().line;
      this.consume();
      return { type: 'PreDec', operand: this.parsePostfix(), line };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek() && this.peek().value === '++') {
        this.consume();
        expr = { type: 'PostInc', operand: expr };
      } else if (this.peek() && this.peek().value === '--') {
        this.consume();
        expr = { type: 'PostDec', operand: expr };
      } else if (this.peek() && this.peek().value === '[') {
        this.consume();
        const idx = this.parseExpr();
        this.expect(']');
        expr = { type: 'Index', object: expr, index: idx };
      } else if (this.peek() && this.peek().value === '.') {
        this.consume();
        const prop = this.consume().value;
        expr = { type: 'Member', object: expr, prop };
      } else if (this.peek() && this.peek().value === '->') {
        this.consume();
        const prop = this.consume().value;
        expr = { type: 'PtrMember', object: expr, prop };
      } else {
        break;
      }
    }
    return expr;
  }

  parsePrimary() {
    const t = this.peek();
    if (!t) throw new Error('Unexpected end of expression');

    if (t.value === '(') {
      this.consume();
      const expr = this.parseExpr();
      this.expect(')');
      return expr;
    }

    if (t.type === 'number') {
      this.consume();
      return { type: 'Literal', value: parseFloat(t.value), raw: t.value, line: t.line };
    }

    if (t.type === 'string') {
      this.consume();
      const str = t.value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      return { type: 'Literal', value: str, raw: t.value, line: t.line };
    }

    if (t.value === 'true') { this.consume(); return { type: 'Literal', value: true, line: t.line }; }
    if (t.value === 'false') { this.consume(); return { type: 'Literal', value: false, line: t.line }; }
    if (t.value === 'nullptr') { this.consume(); return { type: 'Literal', value: null, line: t.line }; }
    if (t.value === 'endl') { this.consume(); return { type: 'Literal', value: '\n', line: t.line }; }

    if (t.value === 'new') {
      this.consume();
      const newType = this.consume().value;
      let isArray = false;
      let arraySize = null;
      if (this.peek() && this.peek().value === '[') {
        this.consume();
        arraySize = this.parseExpr();
        this.expect(']');
        isArray = true;
      }
      return { type: 'New', newType, isArray, arraySize, line: t.line };
    }

    if (t.type === 'identifier') {
      this.consume();
      // function call
      if (this.peek() && this.peek().value === '(') {
        this.consume();
        const args = [];
        while (this.peek() && this.peek().value !== ')') {
          args.push(this.parseExpr());
          if (this.peek() && this.peek().value === ',') this.consume();
        }
        this.expect(')');
        return { type: 'Call', callee: t.value, args, line: t.line };
      }
      return { type: 'Identifier', name: t.value, line: t.line };
    }

    // skip unknown token
    this.consume();
    return { type: 'Literal', value: 0, line: t.line };
  }
}

// ── Interpreter ────────────────────────────────────────────────────────────────

class Interpreter {
  constructor(ast) {
    this.ast = ast;
    this.functions = {};       // name → FuncDef node
    this.callStack = [];       // array of frames
    this.heap = {};            // id → { type, size, values, freed }
    this.heapCounter = 1;
    this.output = '';
    this.steps = [];
    this.stepCount = 0;
  }

  run() {
    // Register all functions
    for (const node of this.ast.body) {
      if (node.type === 'FuncDef') this.functions[node.name] = node;
    }

    // Execute top-level statements (non-function)
    const globalFrame = { name: '<global>', vars: {}, line: 0 };
    this.callStack.push(globalFrame);

    for (const node of this.ast.body) {
      if (node.type !== 'FuncDef') this.execNode(node);
    }

    // Call main() if defined
    if (this.functions['main']) {
      this.callFunction('main', [], null);
    }
  }

  // ── Step capture ─────────────────────────────────────────────────────────────
  captureStep(line, description) {
    if (this.stepCount++ > MAX_STEPS) throw new Error('MAX_STEPS exceeded');

    const stackSnapshot = this.callStack.map(frame => ({
      name: frame.name,
      line: frame.line,
      vars: Object.entries(frame.vars).map(([k, v]) => ({
        name: k,
        value: v.value,
        type: v.type,
        isPtr: v.isPtr || false,
        heapRef: v.heapRef || null,
      })),
    }));

    const heapSnapshot = Object.entries(this.heap)
      .filter(([, h]) => !h.freed)
      .map(([id, h]) => ({ id, type: h.type, size: h.size, values: [...h.values] }));

    this.steps.push({
      line,
      description,
      stack: stackSnapshot,
      heap: heapSnapshot,
      output: this.output,
    });
  }

  // ── Frame helpers ─────────────────────────────────────────────────────────────
  frame() { return this.callStack[this.callStack.length - 1]; }

  getVar(name) {
    for (let i = this.callStack.length - 1; i >= 0; i--) {
      if (name in this.callStack[i].vars) return this.callStack[i].vars[name];
    }
    return null;
  }

  setVar(name, val) {
    for (let i = this.callStack.length - 1; i >= 0; i--) {
      if (name in this.callStack[i].vars) {
        this.callStack[i].vars[name].value = val;
        return;
      }
    }
    // declare in current frame if not found
    this.frame().vars[name] = { value: val, type: 'auto' };
  }

  // ── Expression evaluator ──────────────────────────────────────────────────────
  evalExpr(node) {
    if (!node) return undefined;

    switch (node.type) {
      case 'Literal': return node.value;

      case 'Identifier': {
        const v = this.getVar(node.name);
        return v ? v.value : undefined;
      }

      case 'BinOp': {
        const l = this.evalExpr(node.left);
        const r = this.evalExpr(node.right);
        switch (node.op) {
          case '+': return typeof l === 'string' || typeof r === 'string' ? String(l) + String(r) : l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': return r !== 0 ? l / r : 0;
          case '%': return l % r;
          case '<': return l < r;
          case '>': return l > r;
          case '<=': return l <= r;
          case '>=': return l >= r;
          case '==': return l === r;
          case '!=': return l !== r;
          case '&&': return l && r;
          case '||': return l || r;
          default: return 0;
        }
      }

      case 'UnaryOp': {
        const v = this.evalExpr(node.operand);
        if (node.op === '!') return !v;
        if (node.op === '-') return -v;
        return v;
      }

      case 'PostInc': {
        const name = node.operand.name;
        const old = this.getVar(name);
        if (old) { this.setVar(name, old.value + 1); return old.value; }
        return 0;
      }

      case 'PostDec': {
        const name = node.operand.name;
        const old = this.getVar(name);
        if (old) { this.setVar(name, old.value - 1); return old.value; }
        return 0;
      }

      case 'PreInc': {
        const name = node.operand.name;
        const v = this.getVar(name);
        if (v) { const nv = v.value + 1; this.setVar(name, nv); return nv; }
        return 0;
      }

      case 'PreDec': {
        const name = node.operand.name;
        const v = this.getVar(name);
        if (v) { const nv = v.value - 1; this.setVar(name, nv); return nv; }
        return 0;
      }

      case 'Assign': {
        let val = this.evalExpr(node.right);
        if (node.op === '+=') val = this.evalExpr(node.left) + val;
        if (node.op === '-=') val = this.evalExpr(node.left) - val;
        if (node.op === '*=') val = this.evalExpr(node.left) * val;
        if (node.op === '/=') val = this.evalExpr(node.left) / val;

        if (node.left.type === 'Identifier') {
          this.setVar(node.left.name, val);
        } else if (node.left.type === 'Index') {
          const obj = this.getVar(node.left.object.name);
          const idx = this.evalExpr(node.left.index);
          if (obj && Array.isArray(obj.value)) obj.value[idx] = val;
          else if (obj && obj.heapRef) {
            const h = this.heap[obj.heapRef];
            if (h) h.values[idx] = val;
          }
        } else if (node.left.type === 'Deref') {
          const ptrVar = this.getVar(node.left.operand.name);
          if (ptrVar && ptrVar.heapRef) {
            const h = this.heap[ptrVar.heapRef];
            if (h) h.values[0] = val;
          }
        }
        return val;
      }

      case 'Index': {
        const obj = this.getVar(node.object.name);
        const idx = this.evalExpr(node.index);
        if (obj) {
          if (Array.isArray(obj.value)) return obj.value[idx];
          if (obj.heapRef) {
            const h = this.heap[obj.heapRef];
            return h ? h.values[idx] : undefined;
          }
        }
        return undefined;
      }

      case 'Deref': {
        const ptrVar = this.getVar(node.operand.name);
        if (ptrVar && ptrVar.heapRef) {
          const h = this.heap[ptrVar.heapRef];
          return h ? h.values[0] : null;
        }
        return null;
      }

      case 'AddressOf': {
        const v = this.getVar(node.operand.name);
        return v ? `&${node.operand.name}` : null;
      }

      case 'New': {
        const id = `heap_${this.heapCounter++}`;
        const size = node.isArray ? (this.evalExpr(node.arraySize) || 1) : 1;
        this.heap[id] = {
          type: node.newType,
          size,
          values: new Array(size).fill(node.newType === 'bool' ? false : node.newType === 'string' ? '' : 0),
          freed: false,
        };
        return id; // pointer value is the heap id
      }

      case 'Call': {
        const args = node.args.map(a => this.evalExpr(a));
        return this.callFunction(node.callee, args, node.line);
      }

      case 'ArrayLiteral': {
        return node.elements.map(e => this.evalExpr(e));
      }

      case 'Member': {
        const obj = this.getVar(node.object.name);
        if (obj && typeof obj.value === 'object' && obj.value !== null) {
          return obj.value[node.prop];
        }
        // string.size() / string.length() etc
        if (node.prop === 'size' || node.prop === 'length') return obj ? String(obj.value).length : 0;
        return undefined;
      }

      case 'PtrMember': {
        const ptr = this.getVar(node.object.name);
        if (ptr && ptr.heapRef) {
          const h = this.heap[ptr.heapRef];
          return h ? h.values[node.prop] : undefined;
        }
        return undefined;
      }

      default: return undefined;
    }
  }

  // ── Statement executor ────────────────────────────────────────────────────────
  execNode(node) {
    if (!node) return;

    switch (node.type) {
      case 'Block':
        for (const s of node.body) {
          const r = this.execNode(s);
          if (r && r.__return__) return r;
        }
        break;

      case 'VarDecl': {
        this.frame().line = node.line;
        const val = node.init ? this.evalExpr(node.init) : this.defaultValue(node.varType);
        const isPtr = node.isPtr;
        const heapRef = (typeof val === 'string' && val.startsWith('heap_')) ? val : null;

        if (node.isArray && !heapRef) {
          const arr = Array.isArray(val) ? val : new Array(this.evalExpr(node.arraySize)).fill(this.defaultValue(node.varType));
          this.frame().vars[node.name] = { value: arr, type: node.varType + '[]', isPtr };
        } else {
          this.frame().vars[node.name] = { value: heapRef || val, type: node.varType, isPtr, heapRef };
        }
        this.captureStep(node.line, `Declare ${node.varType} ${node.name} = ${JSON.stringify(heapRef || val)}`);
        break;
      }

      case 'ExprStmt': {
        this.frame().line = node.line;
        const result = this.evalExpr(node.expr);
        if (node.expr.type === 'Assign') {
          const lhs = node.expr.left.name || 'var';
          this.captureStep(node.line, `Assign ${lhs} = ${JSON.stringify(result)}`);
        } else if (node.expr.type === 'Call') {
          // already captured inside callFunction
        } else {
          this.captureStep(node.line, `Evaluate expression`);
        }
        break;
      }

      case 'If': {
        this.frame().line = node.line;
        const test = this.evalExpr(node.test);
        this.captureStep(node.line, `if condition → ${test ? 'true' : 'false'}`);
        if (test) {
          const r = this.execNode(node.consequent);
          if (r && r.__return__) return r;
        } else if (node.alternate) {
          const r = this.execNode(node.alternate);
          if (r && r.__return__) return r;
        }
        break;
      }

      case 'While': {
        let iters = 0;
        while (true) {
          if (++iters > MAX_ITERATIONS) { this.captureStep(node.line, '⚠ Iteration limit reached'); break; }
          this.frame().line = node.line;
          const test = this.evalExpr(node.test);
          this.captureStep(node.line, `while condition → ${test ? 'true (continue)' : 'false (exit)'}`);
          if (!test) break;
          const r = this.execNode(node.body);
          if (r && r.__return__) return r;
        }
        break;
      }

      case 'For': {
        if (node.init) this.execNode(node.init);
        let iters = 0;
        while (true) {
          if (++iters > MAX_ITERATIONS) { this.captureStep(node.line, '⚠ Iteration limit reached'); break; }
          if (node.test) {
            const test = this.evalExpr(node.test);
            this.captureStep(node.line, `for condition → ${test ? 'continue' : 'exit'}`);
            if (!test) break;
          }
          const r = this.execNode(node.body);
          if (r && r.__return__) return r;
          if (node.update) this.evalExpr(node.update);
        }
        break;
      }

      case 'Return': {
        this.frame().line = node.line;
        const val = node.value ? this.evalExpr(node.value) : undefined;
        this.captureStep(node.line, `return ${JSON.stringify(val)}`);
        return { __return__: true, value: val };
      }

      case 'Delete': {
        this.frame().line = node.line;
        const ptrName = node.expr.name;
        const v = this.getVar(ptrName);
        if (v && v.heapRef && this.heap[v.heapRef]) {
          this.heap[v.heapRef].freed = true;
          v.heapRef = null;
          v.value = null;
        }
        this.captureStep(node.line, `delete ${ptrName} (heap freed)`);
        break;
      }

      case 'Cout': {
        this.frame().line = node.line;
        let out = '';
        for (const p of node.parts) {
          const v = this.evalExpr(p);
          out += (v === '\n' ? '\n' : String(v ?? ''));
        }
        this.output += out;
        this.captureStep(node.line, `cout → "${out.replace(/\n/g, '\\n')}"`);
        break;
      }

      case 'FuncDef':
        break; // already registered

      default:
        break;
    }
  }

  callFunction(name, argVals, line) {
    const stdlib = this.callStdlib(name, argVals);
    if (stdlib !== undefined) return stdlib;

    const fn = this.functions[name];
    if (!fn) { this.captureStep(line || 0, `⚠ Unknown function: ${name}`); return undefined; }

    if (this.callStack.length > 20) {
      this.captureStep(line || 0, '⚠ Stack overflow (recursion too deep)');
      return undefined;
    }

    const newFrame = { name, line: fn.line, vars: {} };
    fn.params.forEach((p, i) => {
      newFrame.vars[p.name] = { value: argVals[i] ?? this.defaultValue(p.type), type: p.type, isPtr: p.isPtr };
    });

    this.callStack.push(newFrame);
    this.captureStep(fn.line, `Enter function ${name}(${argVals.map(v => JSON.stringify(v)).join(', ')})`);

    let retVal;
    for (const stmt of fn.body.body) {
      const r = this.execNode(stmt);
      if (r && r.__return__) { retVal = r.value; break; }
    }

    this.callStack.pop();
    this.captureStep(line || fn.line, `Return from ${name} → ${JSON.stringify(retVal)}`);
    return retVal;
  }

  callStdlib(name, args) {
    const stdlib = {
      // Math
      abs: ([x]) => Math.abs(x),
      sqrt: ([x]) => Math.sqrt(x),
      pow: ([x, y]) => Math.pow(x, y),
      max: ([a, b]) => Math.max(a, b),
      min: ([a, b]) => Math.min(a, b),
      floor: ([x]) => Math.floor(x),
      ceil: ([x]) => Math.ceil(x),
      round: ([x]) => Math.round(x),
      // String
      strlen: ([s]) => String(s).length,
      // Output (already handled via cout, but just in case)
      printf: ([fmt, ...rest]) => { this.output += String(fmt); return 0; },
    };
    if (name in stdlib) return stdlib[name](args);
    return undefined;
  }

  defaultValue(type) {
    if (type === 'bool') return false;
    if (type === 'string') return '';
    if (type === 'char') return '\0';
    return 0;
  }
}

// ── Public API ─────────────────────────────────────────────────────────────────

function parseAndExecute(code) {
  const errors = [];
  let tokens, ast;

  try {
    tokens = tokenize(code);
  } catch (e) {
    return { steps: [], errors: [{ message: 'Tokenization error: ' + e.message, line: 0 }] };
  }

  try {
    const parser = new Parser(tokens);
    ast = parser.parse();
  } catch (e) {
    return { steps: [], errors: [{ message: 'Parse error: ' + e.message, line: 0 }] };
  }

  try {
    const interp = new Interpreter(ast);
    interp.run();
    return { steps: interp.steps, errors: [] };
  } catch (e) {
    if (e.message === 'MAX_STEPS exceeded') {
      return { steps: [], errors: [{ message: 'Execution exceeded maximum step limit (infinite loop?)', line: 0 }] };
    }
    return { steps: [], errors: [{ message: 'Runtime error: ' + e.message, line: 0 }] };
  }
}

module.exports = { parseAndExecute };
