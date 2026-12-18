# Git History Explorer

An interactive web workspace for exploring Git commit history, module dependency graphs, and repository insights grounded in verifiable Git data.

<p align="left">
  <a href="https://git-explorer-gold.vercel.app">
    <img src="https://img.shields.io/badge/Git_History_Explorer-Live_App-090b0d?style=for-the-badge&logo=vercel&logoColor=5fd8e8" alt="Git History Explorer Live App" />
  </a>
</p>

---

## Problem
Reading raw `git log` output and manually tracing how files connect across commits is slow. It makes spotting high-churn hotspots, debugging regressions, and estimating change impact difficult.

## Solution
Git History Explorer clones any public GitHub repository on a Fastify backend, parses real commit and import data with the Git CLI, and displays it inside an interactive React + Vite workspace with commit timelines, module dependency graphs, and evidence-backed Q&A.

---

## Key Features
- **History View:** Browse commit lanes, timelines, and file diffs directly from repository history.
- **Modules Graph:** Interactive dependency graph with cursor-centered zoom, drag-to-pan, focus mode, and **blast radius** inspection showing upstream and downstream impact.
- **Insights:** Highlights high-churn files, hotspots, and contributor activity patterns.
- **Ask with Receipts:** Natural language Q&A where answers link directly to actual commit hashes, diffs, and file paths.

## How It Differs from Generic Chatbots
Unlike general-purpose chatbots that rely on pasted code snippets without full repository context:
- **Evidence-Backed Results:** Every insight and answer links to real commit SHAs, file paths, and diffs rather than unverified summaries.
- **Direct Dependency Mapping:** Generates an interactive module dependency graph and blast-radius view straight from the cloned codebase.
- **Deterministic Git Data:** Combines exact Git CLI history analysis with structured Q&A so every claim can be verified inside the timeline.

---

## Target Users
- **Software Developers:** Tracing regressions, refactoring safely, and checking downstream impact before changing a module.
- **Code Reviewers & Students:** Exploring unfamiliar repositories and understanding how codebases evolve over time.

---

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS (`apps/web`)
- **Backend:** Fastify, TypeScript, Git CLI (`apps/server`)
- **Deployment:** Vercel (frontend) and Railway (backend)

## Getting Started

```bash
# Install dependencies
npm install

# Type-check both workspaces
npm run typecheck

# Build for production
npm run build
```
## License
Licensed under the [MIT License](./LICENSE).

---

## Author
Built by **Samia Zahid**

<p align="left">
  <a href="https://github.com/SamiaaZahid" target="_blank">
    <img src="https://skillicons.dev/icons?i=github" width="38" height="38" alt="GitHub" />
  </a>
  &nbsp;&nbsp;
  <a href="https://www.linkedin.com/in/samia-zahid-92714436a" target="_blank">
    <img src="https://skillicons.dev/icons?i=linkedin" width="38" height="38" alt="LinkedIn" />
  </a>
  &nbsp;&nbsp;
  <a href="https://git-explorer-gold.vercel.app" target="_blank">
    <img src="https://skillicons.dev/icons?i=vercel" width="38" height="38" alt="Git History Explorer" />
  </a>
</p>
  <a href="[https://git-explorer-gold.vercel.app](https://git-explorer-gold.vercel.app)">
    <img src="[https://img.shields.io/badge/Git_History_Explorer-090b0d?style=for-the-badge&logo=vercel&logoColor=5fd8e8](https://img.shields.io/badge/Git_History_Explorer-090b0d?style=for-the-badge&logo=vercel&logoColor=5fd8e8)" alt="Git History Explorer" />
  </a>
</p>

