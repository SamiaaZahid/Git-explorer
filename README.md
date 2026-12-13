# Git History Explorer

An interactive web workspace for exploring Git commit lanes, module dependency graphs, and repository history backed by evidence.

## Problem
Reading raw Git logs and tracing how files and modules connect across commits takes time and makes it hard to spot architectural hotspots or dependency impact quickly.

## Solution
Git History Explorer clones and analyzes repositories through a Fastify backend and presents commit history, interactive module graphs, and receipt-backed Q&A in a React + Vite interface.

## Target Users
- **Software Developers & Engineers:** Inspecting commit timelines, module dependencies, and blast radius during debugging or refactoring.
- **Technical Reviewers & Students:** Exploring unfamiliar codebases and understanding how repositories evolve over time.

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Fastify, TypeScript, Git CLI
- **Hosting:** Vercel (web) and Railway (server)

## Getting Started

```bash
npm install
npm run typecheck
npm run build
---

### 2. `LICENSE` (MIT License)

```text
MIT License

Copyright (c) 2026 Samia Zahid

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

