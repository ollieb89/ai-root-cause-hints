# ai-root-cause-hints

[![AI DevOps Actions Suite](https://img.shields.io/badge/AI%20DevOps%20Actions-Suite-blue?logo=github)](https://github.com/ollieb89/ai-devops-actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> Explain why your AI pipeline failed — not just that it failed.

Correlates signals from across your AI DevOps Actions suite — eval failures, RAG changes, cost spikes, PR quality, and output safety — and produces actionable root cause hints with confidence levels. Rule-based, deterministic, no LLM required.

## Why this exists

Your CI already tells you **what** failed. This tells you **why**.

| Without ai-root-cause-hints | With ai-root-cause-hints |
|-----------------------------|--------------------------|
| ❌ Eval failed | ❌ Eval failed |
| | ↳ **Likely cause:** RAG corpus changed (15% deletion in /docs/support/) |
| | ↳ **Confidence:** HIGH |
| | ↳ Re-run evals with previous corpus snapshot |

## Usage

### Minimal — pipe outputs from other actions

```yaml
- id: evals
  uses: ollieb89/ai-workflow-evals@v1.0.0
  with:
    eval-suite: ./evals

- id: context
  uses: ollieb89/pr-context-enricher@v1.0.0
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}

- uses: ollieb89/ai-root-cause-hints@v1.0.0
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    eval-failures: ${{ steps.evals.outputs.failures }}
    risk-level: ${{ steps.context.outputs.risk-level }}
    complexity-score: ${{ steps.context.outputs.complexity-score }}
    pr-number: ${{ github.event.pull_request.number }}
```

### Full pipeline — all signal sources

```yaml
- uses: ollieb89/ai-root-cause-hints@v1.0.0
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    # ai-workflow-evals
    eval-failures: ${{ steps.evals.outputs.failures }}
    eval-suite: './evals'
    # rag-change-detector
    rag-deletion-pct: ${{ steps.rag.outputs.deletion-pct }}
    rag-path: './knowledge-base'
    # llm-cost-tracker
    cost-spike: ${{ steps.cost.outputs.spike-multiplier }}
    model: 'claude-sonnet-4'
    # ai-pr-guardian
    pr-quality-score: ${{ steps.guardian.outputs.score }}
    # ai-output-redacter
    redaction-hits: ${{ steps.redacter.outputs.hits }}
    # pr-context-enricher
    risk-level: ${{ steps.context.outputs.risk-level }}
    complexity-score: ${{ steps.context.outputs.complexity-score }}
    pr-number: ${{ github.event.pull_request.number }}
    fail-on-findings: 'false'
```

### Custom signals (JSON)

```yaml
- uses: ollieb89/ai-root-cause-hints@v1.0.0
  with:
    signals-json: |
      [
        {"source": "custom", "type": "eval_failure", "severity": "error", "value": 3},
        {"source": "custom", "type": "rag_change", "severity": "error", "value": 18.5}
      ]
```

## Correlation rules

| Signals | Hint | Confidence |
|---------|------|-----------|
| `eval_failure` + `rag_change` | Knowledge drift likely cause | HIGH (>10% deletion) / MEDIUM |
| `cost_spike` + `low_pr_quality` | Bad prompt landed | MEDIUM |
| `redaction_hit` + `high_pr_risk` or `low_pr_quality` | Sensitive data leak from risky change | HIGH |
| `eval_failure` + `low_pr_quality` (no RAG change) | Prompt regression | MEDIUM |
| `eval_failure` + `high_pr_risk` only | High-complexity change side effect | LOW |
| `cost_spike` alone | Unconstrained generation loop | MEDIUM |
| `redaction_hit` alone | Environmental exposure | MEDIUM |

Rules are deterministic and extensible. No LLM calls, no external dependencies, no rate limits.

## Inputs

| Input | Source action | Description |
|-------|--------------|-------------|
| `eval-failures` | ai-workflow-evals | Number of eval failures |
| `rag-deletion-pct` | rag-change-detector | % of RAG corpus deleted/changed |
| `cost-spike` | llm-cost-tracker | Cost multiplier vs baseline |
| `pr-quality-score` | ai-pr-guardian | PR quality score 0–100 |
| `redaction-hits` | ai-output-redacter | Number of sensitive values detected |
| `risk-level` | pr-context-enricher | PR risk: low / medium / high |
| `signals-json` | custom | Raw signal array as JSON |
| `pr-number` | — | PR number for comment posting |
| `fail-on-findings` | — | Fail the step when hints are found |

## Outputs

| Output | Description |
|--------|-------------|
| `hints-count` | Number of root cause hints generated |
| `has-findings` | Whether correlated patterns were found |
| `top-confidence` | `HIGH` / `MEDIUM` / `LOW` / `none` |
| `signal-count` | Total signals analyzed |

## Part of the AI DevOps Actions suite

| Action | Purpose |
|--------|---------|
| [ai-pr-guardian](https://github.com/ollieb89/ai-pr-guardian) | Gate low-quality and AI-generated PRs |
| [pr-context-enricher](https://github.com/ollieb89/pr-context-enricher) | Rich context summaries for AI code reviewers |
| [ai-output-redacter](https://github.com/ollieb89/ai-output-redacter) | Scan and redact secrets/PII in AI-generated outputs |
| [actions-lockfile-generator](https://github.com/ollieb89/actions-lockfile-generator) | Pin Actions to SHA, prevent supply chain attacks |
| [ai-workflow-evals](https://github.com/ollieb89/ai-workflow-evals) | Run eval suites — catch AI behavioral regressions |
| [mcp-server-tester](https://github.com/ollieb89/mcp-server-tester) | Validate MCP servers: health, compliance, discovery |
| [agent-skill-validator](https://github.com/ollieb89/agent-skill-validator) | Lint and validate agent skill repos |
| [llm-cost-tracker](https://github.com/ollieb89/llm-cost-tracker) | Track AI API costs in CI, alert on overruns |
| **[ai-root-cause-hints](https://github.com/ollieb89/ai-root-cause-hints)** | **Explain why your AI pipeline failed ← you are here** |

→ [View the full suite](https://github.com/ollieb89/ai-devops-actions)

## License

MIT © [ollieb89](https://github.com/ollieb89)
