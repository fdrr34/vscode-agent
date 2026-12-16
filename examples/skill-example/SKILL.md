---
name: Clean Feature Scaffold
slug: clean-feature
description: Scaffold a Clean Architecture vertical slice using Graphify context.
triggers: scaffold feature, new module
enabled: true
---
1. Call `graphify_overview` or `graphify_query` if `graphify-out/graph.json` exists.
2. Create domain -> application -> infrastructure -> presentation files.
3. Verify with `get_diagnostics`.
