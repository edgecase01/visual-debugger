# Visual Debugger

A web-based C++ execution visualizer built with the MERN stack.
Step through C++ code and watch stack frames, heap allocations, and program output update in real time.

---

## Project Structure

```
visual-debugger/
├── package.json            ← root scripts (uses concurrently)
├── server/
│   ├── package.json
│   └── src/
│       ├── index.js        ← Express API server
│       └── executor.js     ← C++ parser + interpreter engine
└── client/
    ├── package.json
    └── src/
        ├── App.js / App.css
        ├── index.js / index.css
        └── components/
            ├── CodeEditor   ← syntax-highlighted editor with active-line marker
            ├── ControlBar   ← compile, step, auto-play controls
            ├── StackPanel   ← call-stack frames + local variables
            ├── HeapPanel    ← heap-allocated objects (new / delete)
            ├── OutputPanel  ← cout output
            ├── ErrorPanel   ← compilation / runtime errors
            └── StepInfo     ← current line + description banner
```

---

## Quick Start

### 1. Install dependencies

```bash
# From the project root
npm run install:all
```

This installs root, server, and client dependencies.

### 2. Start development servers

```bash
npm run dev
```

This starts:
- **Backend** on `http://localhost:5000`  (nodemon, auto-restarts)
- **Frontend** on `http://localhost:3000` (Create React App)

The React dev server proxies `/api/*` requests to the backend automatically.

---

## API Reference

| Method | Endpoint                        | Description                          |
|--------|---------------------------------|--------------------------------------|
| POST   | `/api/compile`                  | Parse & execute code; create session |
| GET    | `/api/session/:id/step/:n`      | Get execution state at step N        |
| GET    | `/api/session/:id/all`          | Get all steps for a session          |
| DELETE | `/api/session/:id`              | Delete session                       |
| GET    | `/health`                       | Server health check                  |

### POST `/api/compile`

**Request body:**
```json
{ "code": "int main() { ... }" }
```

**Response (success):**
```json
{
  "success": true,
  "sessionId": "uuid-v4",
  "totalSteps": 42
}
```

**Response (error):**
```json
{
  "success": false,
  "errors": [{ "message": "Parse error: ...", "line": 0 }]
}
```

### GET `/api/session/:id/all`

```json
{
  "steps": [
    {
      "line": 5,
      "description": "Declare int x = 5",
      "stack": [
        {
          "name": "main",
          "line": 5,
          "vars": [{ "name": "x", "value": 5, "type": "int", "isPtr": false }]
        }
      ],
      "heap": [],
      "output": ""
    }
  ]
}
```

---

## Supported C++ Subset

The built-in JS interpreter supports:

| Feature                   | Supported |
|---------------------------|-----------|
| `int`, `float`, `double`, `bool`, `char`, `string`, `auto` | ✅ |
| Arithmetic & comparison expressions | ✅ |
| `if / else-if / else`     | ✅ |
| `while` loops             | ✅ |
| `for` loops               | ✅ |
| Functions (with recursion) | ✅ |
| `cout <<`                 | ✅ |
| `new` / `delete`          | ✅ (heap tracking) |
| Pointers (`int*`, `*ptr`, `&var`) | ✅ |
| Stack arrays (`int arr[n]`) | ✅ |
| `return` statements       | ✅ |
| `#include` / `using namespace std` | ✅ (ignored safely) |
| Standard math (`abs`, `sqrt`, `pow`, `max`, `min`) | ✅ |
| Templates / STL containers | ❌ (not yet) |
| Multi-file programs       | ❌ |

---

## Safety & Limits

- All code runs inside the Node.js process (no shell access)
- Max **500 execution steps** per run (prevents infinite loops)
- Max **200 loop iterations** per loop
- Max **20 call-stack depth** (prevents stack overflow)
- Max code size: **10 KB**
- Rate limit: **30 requests / minute** per IP
- Sessions auto-expire after **30 minutes**

---

## Production Build

```bash
# Build React frontend
cd client && npm run build

# Serve the build from Express (add static middleware to server/src/index.js)
# Or deploy client to Vercel / Netlify and server to Railway / Render
```

---

## Tech Stack

| Layer     | Technology                         |
|-----------|------------------------------------|
| Frontend  | React 18, CSS Variables            |
| Backend   | Node.js, Express 4                 |
| Executor  | Custom JS-based C++ interpreter    |
| Database  | In-memory (MongoDB-ready, see §6)  |
| Fonts     | JetBrains Mono, Space Mono         |

---

## Extending with MongoDB

The session store is currently in-memory (`Map`). To persist sessions with MongoDB:

```bash
cd server && npm install mongoose
```

Then replace the `sessions` Map in `index.js` with Mongoose model calls:

```js
const mongoose = require('mongoose');
mongoose.connect(process.env.MONGO_URI);

const SessionSchema = new mongoose.Schema({
  sessionId: String,
  code: String,
  steps: Array,
  createdAt: { type: Date, expires: 1800 }, // TTL index = 30 min
});
const Session = mongoose.model('Session', SessionSchema);
```

---

## License

MIT — see SRS document for full project context.
Prepared by Pratham Varma · Thakur College of Engineering and Technology
