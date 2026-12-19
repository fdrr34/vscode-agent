# Forge Code Agent

Forge Code Agent is a professional, minimal, and modern AI coding assistant for Visual Studio Code, featuring a sophisticated **Dark Navy** design and a powerful **Hybrid RAG** engine. It is designed to bridge the gap between simple chat interfaces and autonomous coding agents.

## 🚀 Key Features

### 🧠 Intelligence & Context
- **Hybrid RAG Engine (`RagIndexService`):** 
  - Combines **Code-Aware BM25** with **Vector Embeddings** (supports OpenAI-compatible and Ollama/nomic-embed-text).
  - Intelligent code-boundary chunking (class/function aware).
  - Incremental indexing using SHA-256 to keep your workspace clean.
  - Use `@codebase` or `/index` to trigger deep codebase searches.
- **Graphify Integration:** Seamlessly interacts with your project's knowledge graph (`graphify-out/graph.json`). Use `@graph` to query structural relationships.
- **Rules & Skills System:** Extend the agent's capabilities by adding custom `.md` rules or specialized skills in the `.agent/` directory.
- **Mid-Chat Compaction:** Prevents context overflow by intelligently summarizing conversation history using LLM-driven compaction.

### 🛠️ Developer Experience
- **Plan/Act Modes:** Switch between "Plan" (reasoning/architecting) and "Act" (executing/editing) modes.
- **In-Chat Model Switcher:** Change your LLM provider (OpenAI vs. Ollama) instantly via a dropdown inside the chat window.
- **Live Annotations:** Correct the agent mid-execution with real-time feedback (e.g., "Wait, use this library instead").
- **Shadow Git Checkpoints:** Automatically creates safe points before major edits.
- **MCP Support:** Connect to Model Context Protocol (Stdio & HTTP) for expanded tool access.

### 🎨 UI/UX
- **Dark Navy Aesthetic:** A premium, high-contrast, minimal interface designed for deep focus.
- **Dual-Language Support:** Native support for **Persian (RTL)** and **English (LTR)** with automatic layout switching.

---

## 📦 Installation

### From Source
1. Clone the repository.
2. Run the installation script:
   ```bash
   npm run install:all
   ```
3. Build the extension:
   ```bash
   npm run build
   ```
4. Install the generated `.vsix` file in VS Code:
   ```bash
   code --install-extension forge-code-agent-1.3.0.vsix
   ```

### From VSIX
If you have the `.vsix` file:
1. Open VS Code.
2. Go to the **Extensions** view.
3. Click the `...` (More Actions) menu.
4. Select **Install from VSIX...** and choose the file.

---

## 📖 Quick Start Guide

### 1. Indexing your Codebase
Before asking complex questions, index your project:
- Type `/index` in the chat.
- Or click the **Database icon** in the Forge Agent view.

### 2. Using the Agent
- **Ask a question:** "How does the authentication flow work?"
- **Request a change:** "Refactor the `UserService` to use the new repository pattern."
- **Use @mentions:** 
  - `@codebase`: Search the entire indexed project.
  - `@graph`: Query the structural graph of your code.

### 3. Customizing Behavior
- **Rules:** Create `.agent/rules/my-rule.md` to enforce coding standards.
- **Skills:** Create a skill in `.agent/skills/` to give the agent new "tools" it can call.

---

## 🛠️ Configuration

You can fine-tune the agent via VS Code Settings (`Ctrl+,`):
- `forgeAgent.defaultLanguage`: Set to `fa` (Persian) or `en` (English).
- `forgeAgent.compactionThreshold`: Adjust when the agent should summarize history.
- `forgeAgent.maxAgentSteps`: Limit the number of autonomous steps per request.

---

## 📖 راهنمای استفاده (فارسی)

[برای مشاهده راهنمای فارسی، فایل USAGE_FA.md را باز کنید]
