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
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

