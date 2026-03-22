"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.correlate = correlate;
const RULES = [
    // eval fail + RAG change → knowledge drift
    {
        id: 'eval_fail_rag_change',
        match: (s) => has(s, 'eval_failure') && has(s, 'rag_change'),
        build: (s) => {
            const rag = find(s, 'rag_change');
            const pct = rag.value ?? 0;
            return {
                title: 'Eval failure likely caused by knowledge drift',
                explanation: `Evals failed and your RAG corpus changed (${pct.toFixed(1)}% deletion). ` +
                    `When source documents are removed or modified, AI outputs drift from expected answers even if the prompt and model are unchanged.`,
                confidence: pct > 10 ? 'HIGH' : 'MEDIUM',
                signals_used: ['ai-workflow-evals/eval_failure', 'rag-change-detector/rag_change'],
                suggested_actions: [
                    `Review deleted/modified documents in ${rag.metadata?.['path'] ?? 'your RAG corpus'}`,
                    'Re-run evals with the previous corpus snapshot to confirm',
                    'Pin your corpus version or add a corpus change gate before eval runs',
                ],
            };
        },
    },
    // cost spike + low PR quality → bad prompt landed
    {
        id: 'cost_spike_low_pr_quality',
        match: (s) => has(s, 'cost_spike') && has(s, 'low_pr_quality'),
        build: (s) => {
            const cost = find(s, 'cost_spike');
            const pr = find(s, 'low_pr_quality');
            const multiplier = cost.value ?? 0;
            return {
                title: 'Cost spike likely caused by a low-quality prompt change',
                explanation: `API costs spiked ${multiplier.toFixed(1)}x while a low-quality PR (score: ${pr.value ?? '?'}/100) ` +
                    `landed. Low-quality PRs often introduce verbose prompts, removed caching, or unconstrained generation loops.`,
                confidence: 'MEDIUM',
                signals_used: ['llm-cost-tracker/cost_spike', 'ai-pr-guardian/low_pr_quality'],
                suggested_actions: [
                    'Inspect the merged PR for prompt length changes or removed token limits',
                    'Check if output token caps were removed or relaxed',
                    'Add a cost gate to future PRs that modify prompt files',
                ],
            };
        },
    },
    // redaction hit + high PR risk → risky code path exposed secrets
    {
        id: 'redaction_hit_high_risk',
        match: (s) => has(s, 'redaction_hit') && (has(s, 'high_pr_risk') || has(s, 'low_pr_quality')),
        build: (s) => {
            const redact = find(s, 'redaction_hit');
            const hits = redact.value ?? 0;
            return {
                title: 'Sensitive data leak linked to high-risk code change',
                explanation: `${hits} sensitive value(s) were detected in AI outputs after a high-risk PR landed. ` +
                    `High-complexity changes often introduce new code paths that expose credentials, tokens, or PII through AI-generated content.`,
                confidence: 'HIGH',
                signals_used: ['ai-output-redacter/redaction_hit', has(s, 'high_pr_risk') ? 'pr-context-enricher/high_pr_risk' : 'ai-pr-guardian/low_pr_quality'],
                suggested_actions: [
                    'Audit the merged PR for new environment variable access or config file reads',
                    'Verify AI prompts do not include raw secrets or API keys',
                    'Add ai-output-redacter to your PR gate, not just post-merge',
                ],
            };
        },
    },
    // eval fail + low PR quality (no RAG change) → prompt regression
    {
        id: 'eval_fail_low_pr_quality',
        match: (s) => has(s, 'eval_failure') && has(s, 'low_pr_quality') && !has(s, 'rag_change'),
        build: (s) => {
            const pr = find(s, 'low_pr_quality');
            return {
                title: 'Eval failure likely caused by a prompt regression',
                explanation: `Evals failed after a low-quality PR (score: ${pr.value ?? '?'}/100) was merged. ` +
                    `Without a RAG corpus change, the most likely cause is a direct modification to prompt templates, system messages, or output parsers.`,
                confidence: 'MEDIUM',
                signals_used: ['ai-workflow-evals/eval_failure', 'ai-pr-guardian/low_pr_quality'],
                suggested_actions: [
                    'Compare prompt files between the current and previous commit',
                    'Check for changes to system messages, few-shot examples, or output format instructions',
                    'Run evals on the previous HEAD to confirm this is the regression point',
                ],
            };
        },
    },
    // eval fail + high PR risk (no other signals) → complexity change
    {
        id: 'eval_fail_high_risk',
        match: (s) => has(s, 'eval_failure') && has(s, 'high_pr_risk') && !has(s, 'rag_change') && !has(s, 'low_pr_quality'),
        build: (s) => {
            const risk = find(s, 'high_pr_risk');
            const complexity = risk.metadata?.['complexity'] ?? '?';
            return {
                title: 'Eval failure likely caused by a high-complexity change',
                explanation: `Evals failed after a high-risk PR landed (complexity: ${complexity}/10). ` +
                    `Large, high-complexity changes frequently affect AI behavior through side effects: changed dependencies, ` +
                    `modified data models, or refactored helpers used by prompt generation code.`,
                confidence: 'LOW',
                signals_used: ['ai-workflow-evals/eval_failure', 'pr-context-enricher/high_pr_risk'],
                suggested_actions: [
                    'Review the PR for changes to code that constructs or formats prompts',
                    'Check for dependency upgrades that affect tokenization or encoding',
                    'Bisect commits to isolate the specific change that broke evals',
                ],
            };
        },
    },
    // cost spike alone → unconstrained generation
    {
        id: 'cost_spike_alone',
        match: (s) => has(s, 'cost_spike') && !has(s, 'low_pr_quality') && !has(s, 'eval_failure'),
        build: (s) => {
            const cost = find(s, 'cost_spike');
            const model = cost.metadata?.['model'] ?? 'unknown';
            return {
                title: 'Unexplained cost spike — likely unconstrained generation',
                explanation: `API costs spiked ${(cost.value ?? 0).toFixed(1)}x on model "${model}" with no corresponding PR quality or eval issues. ` +
                    `This typically indicates an infinite retry loop, removed max_tokens limit, or a runaway batch job.`,
                confidence: 'MEDIUM',
                signals_used: ['llm-cost-tracker/cost_spike'],
                suggested_actions: [
                    'Check for retry loops without backoff in your LLM call code',
                    'Verify max_tokens or max_completion_tokens is set on all API calls',
                    'Review recent cron job or batch process runs for runaway executions',
                ],
            };
        },
    },
    // redaction hit alone → output pipeline exposure
    {
        id: 'redaction_hit_alone',
        match: (s) => has(s, 'redaction_hit') && !has(s, 'high_pr_risk') && !has(s, 'low_pr_quality'),
        build: (s) => {
            const redact = find(s, 'redaction_hit');
            return {
                title: 'Sensitive data in AI outputs — likely environmental exposure',
                explanation: `${redact.value ?? 'Unknown'} sensitive value(s) detected in AI outputs without a corresponding high-risk code change. ` +
                    `This often means environment variables or secrets were inadvertently injected into prompt context via config loading or template substitution.`,
                confidence: 'MEDIUM',
                signals_used: ['ai-output-redacter/redaction_hit'],
                suggested_actions: [
                    'Audit your prompt construction code for environment variable interpolation',
                    'Check if any config files containing secrets are being read into context',
                    'Ensure your .env files are excluded from all file-based RAG or context loading',
                ],
            };
        },
    },
];
// ─── Helpers ──────────────────────────────────────────────────────────────
function has(signals, type) {
    return signals.some((s) => s.type === type);
}
function find(signals, type) {
    return signals.find((s) => s.type === type);
}
function confidenceRank(c) {
    return c === 'HIGH' ? 3 : c === 'MEDIUM' ? 2 : 1;
}
// ─── Main correlator ──────────────────────────────────────────────────────
function correlate(bundle) {
    const { signals } = bundle;
    const hints = [];
    for (const rule of RULES) {
        if (rule.match(signals)) {
            hints.push(rule.build(signals));
        }
    }
    // Sort by confidence descending
    hints.sort((a, b) => confidenceRank(b.confidence) - confidenceRank(a.confidence));
    // Cap at 3 hints to keep output CI-friendly
    const top = hints.slice(0, 3);
    return {
        hints: top,
        has_findings: top.length > 0,
        signal_count: signals.length,
        top_confidence: top[0]?.confidence ?? null,
    };
}
