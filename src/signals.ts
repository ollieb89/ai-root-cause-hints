// Signal types — normalized inputs from other suite actions

export type SignalSource =
  | 'ai-workflow-evals'
  | 'rag-change-detector'
  | 'llm-cost-tracker'
  | 'ai-pr-guardian'
  | 'ai-output-redacter'
  | 'pr-context-enricher'
  | 'custom';

export type SignalSeverity = 'info' | 'warning' | 'error';

export interface Signal {
  source: SignalSource;
  type: string;        // e.g. 'eval_failure', 'rag_change', 'cost_spike'
  severity: SignalSeverity;
  value?: number;      // numeric context (score, delta, count)
  metadata?: Record<string, unknown>;
}

export interface SignalBundle {
  signals: Signal[];
  pr_number?: number;
  run_id?: string;
}

// Parse raw JSON artifact from each action's outputs
export function parseSignals(raw: unknown): Signal[] {
  if (!raw || typeof raw !== 'object') return [];
  if (Array.isArray(raw)) {
    return raw.filter(isSignal);
  }
  // Single signal object
  if (isSignal(raw)) return [raw];
  return [];
}

function isSignal(v: unknown): v is Signal {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s['source'] === 'string' && typeof s['type'] === 'string';
}

// Build signal bundle from action inputs
export function buildSignalBundle(inputs: Record<string, string>): SignalBundle {
  const signals: Signal[] = [];

  // ai-workflow-evals
  if (inputs['eval-failures']) {
    const count = parseInt(inputs['eval-failures'], 10);
    if (count > 0) {
      signals.push({
        source: 'ai-workflow-evals',
        type: 'eval_failure',
        severity: 'error',
        value: count,
        metadata: { suite: inputs['eval-suite'] ?? 'unknown' },
      });
    }
  }

  // rag-change-detector
  if (inputs['rag-deletion-pct']) {
    const pct = parseFloat(inputs['rag-deletion-pct']);
    if (pct > 0) {
      signals.push({
        source: 'rag-change-detector',
        type: 'rag_change',
        severity: pct > 10 ? 'error' : 'warning',
        value: pct,
        metadata: { path: inputs['rag-path'] ?? 'unknown' },
      });
    }
  }

  // llm-cost-tracker
  if (inputs['cost-spike']) {
    const spike = parseFloat(inputs['cost-spike']);
    if (spike > 0) {
      signals.push({
        source: 'llm-cost-tracker',
        type: 'cost_spike',
        severity: spike > 2 ? 'error' : 'warning',
        value: spike,
        metadata: { model: inputs['model'] ?? 'unknown' },
      });
    }
  }

  // ai-pr-guardian
  if (inputs['pr-quality-score']) {
    const score = parseInt(inputs['pr-quality-score'], 10);
    if (score < 60) {
      signals.push({
        source: 'ai-pr-guardian',
        type: 'low_pr_quality',
        severity: score < 40 ? 'error' : 'warning',
        value: score,
      });
    }
  }

  // ai-output-redacter
  if (inputs['redaction-hits']) {
    const hits = parseInt(inputs['redaction-hits'], 10);
    if (hits > 0) {
      signals.push({
        source: 'ai-output-redacter',
        type: 'redaction_hit',
        severity: 'error',
        value: hits,
        metadata: { mode: inputs['redact-mode'] ?? 'unknown' },
      });
    }
  }

  // pr-context-enricher
  if (inputs['risk-level'] && inputs['risk-level'] !== 'low') {
    signals.push({
      source: 'pr-context-enricher',
      type: 'high_pr_risk',
      severity: inputs['risk-level'] === 'high' ? 'error' : 'warning',
      metadata: { risk: inputs['risk-level'], complexity: inputs['complexity-score'] },
    });
  }

  // custom JSON artifact
  if (inputs['signals-json']) {
    try {
      const parsed = JSON.parse(inputs['signals-json']);
      signals.push(...parseSignals(parsed));
    } catch {
      // invalid JSON — skip
    }
  }

  return {
    signals,
    pr_number: inputs['pr-number'] ? parseInt(inputs['pr-number'], 10) : undefined,
    run_id: inputs['run-id'],
  };
}
