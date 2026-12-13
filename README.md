# Git History Explorer

An interactive web workspace for exploring Git commit lanes, module dependency graphs, and repository history backed by verifiable git evidence.

## Problem
Reading raw Git logs and tracing how files and modules connect across commits takes time and makes it hard to spot architectural hotspots or dependency impact quickly.

## Solution
Git History Explorer clones and analyzes repositories through a Fastify backend and presents commit history, interactive module graphs, and receipt-backed Q&A in a React + Vite interface.

## How It Differs from Generic AI
Unlike general-purpose AI chatbots that guess from pasted snippets or static summaries without repository context:
- **Grounded in Real Git Receipts:** Every answer, insight, and hotspot is tied directly to actual commit hashes, file diffs, and repository history rather than unverified AI guesses.
- **Live AST & Dependency Graph Mapping:** Builds an interactive module dependency graph and blast-radius view directly from the cloned codebase structure.
- **Deterministic Git Facts + AI Reasoning:** Combines exact Git CLI history analysis with AI Q&A so developers can verify *why* a claim is true right inside the timeline.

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
