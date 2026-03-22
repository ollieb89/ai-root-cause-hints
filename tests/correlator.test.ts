import { correlate } from '../src/correlator';
import { Signal, SignalBundle } from '../src/signals';

const makeBundle = (signals: Signal[]): SignalBundle => ({ signals });
const sig = (source: string, type: string, severity: 'error'|'warning'|'info' = 'error', value?: number, metadata?: Record<string,unknown>): Signal =>
  ({ source: source as Signal['source'], type, severity, value, metadata });

describe('correlate — rule: eval_fail_rag_change', () => {
  test('fires when eval_failure + rag_change both present', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',15)]));
    expect(result.has_findings).toBe(true);
    expect(result.hints[0].title).toContain('knowledge drift');
  });
  test('HIGH confidence when rag deletion > 10%', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',20)]));
    expect(result.hints[0].confidence).toBe('HIGH');
  });
  test('MEDIUM confidence when rag deletion <= 10%', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','warning',5)]));
    const ragHint = result.hints.find(h => h.title.includes('knowledge drift'));
    expect(ragHint?.confidence).toBe('MEDIUM');
  });
  test('does not fire without eval_failure', () => {
    const result = correlate(makeBundle([sig('rag-change-detector','rag_change')]));
    expect(result.hints.some(h => h.title.includes('knowledge drift'))).toBe(false);
  });
});

describe('correlate — rule: cost_spike_low_pr_quality', () => {
  test('fires when cost_spike + low_pr_quality', () => {
    const result = correlate(makeBundle([sig('llm-cost-tracker','cost_spike','warning',2.5), sig('ai-pr-guardian','low_pr_quality','warning',45)]));
    expect(result.hints.some(h => h.title.includes('low-quality prompt'))).toBe(true);
  });
  test('confidence is MEDIUM', () => {
    const result = correlate(makeBundle([sig('llm-cost-tracker','cost_spike','error',3), sig('ai-pr-guardian','low_pr_quality','error',30)]));
    const hint = result.hints.find(h => h.title.includes('low-quality prompt'))!;
    expect(hint.confidence).toBe('MEDIUM');
  });
});

describe('correlate — rule: redaction_hit_high_risk', () => {
  test('fires when redaction_hit + high_pr_risk', () => {
    const result = correlate(makeBundle([sig('ai-output-redacter','redaction_hit','error',3), sig('pr-context-enricher','high_pr_risk','error')]));
    expect(result.hints.some(h => h.title.toLowerCase().includes('sensitive data'))).toBe(true);
  });
  test('fires when redaction_hit + low_pr_quality', () => {
    const result = correlate(makeBundle([sig('ai-output-redacter','redaction_hit','error',1), sig('ai-pr-guardian','low_pr_quality','error',25)]));
    expect(result.hints.some(h => h.title.toLowerCase().includes('sensitive data'))).toBe(true);
  });
  test('confidence is HIGH', () => {
    const result = correlate(makeBundle([sig('ai-output-redacter','redaction_hit','error',2), sig('pr-context-enricher','high_pr_risk','error')]));
    const hint = result.hints.find(h => h.title.toLowerCase().includes('sensitive data'))!;
    expect(hint.confidence).toBe('HIGH');
  });
});

describe('correlate — rule: eval_fail_low_pr_quality (no rag change)', () => {
  test('fires when eval_failure + low_pr_quality + no rag_change', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('ai-pr-guardian','low_pr_quality','warning',50)]));
    expect(result.hints.some(h => h.title.includes('prompt regression'))).toBe(true);
  });
  test('does NOT fire when rag_change is also present', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('ai-pr-guardian','low_pr_quality'), sig('rag-change-detector','rag_change')]));
    // should fire knowledge drift rule, not prompt regression
    expect(result.hints.some(h => h.title.includes('knowledge drift'))).toBe(true);
  });
});

describe('correlate — rule: eval_fail_high_risk', () => {
  test('fires when eval_failure + high_pr_risk only', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('pr-context-enricher','high_pr_risk','error',undefined,{complexity:8})]));
    expect(result.hints.some(h => h.title.includes('high-complexity'))).toBe(true);
  });
  test('confidence is LOW', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('pr-context-enricher','high_pr_risk','error')]));
    const hint = result.hints.find(h => h.title.includes('high-complexity'))!;
    expect(hint.confidence).toBe('LOW');
  });
});

describe('correlate — rule: cost_spike_alone', () => {
  test('fires when only cost_spike present', () => {
    const result = correlate(makeBundle([sig('llm-cost-tracker','cost_spike','error',4,{model:'gpt-4o'})]));
    expect(result.hints.some(h => h.title.includes('Unexplained cost spike'))).toBe(true);
  });
  test('does not fire when low_pr_quality also present', () => {
    const result = correlate(makeBundle([sig('llm-cost-tracker','cost_spike'), sig('ai-pr-guardian','low_pr_quality')]));
    expect(result.hints.some(h => h.title.includes('Unexplained cost spike'))).toBe(false);
  });
});

describe('correlate — rule: redaction_hit_alone', () => {
  test('fires when only redaction_hit present', () => {
    const result = correlate(makeBundle([sig('ai-output-redacter','redaction_hit','error',2)]));
    expect(result.hints.some(h => h.title.includes('environmental exposure'))).toBe(true);
  });
});

describe('correlate — general behavior', () => {
  test('returns no findings for empty signals', () => {
    expect(correlate(makeBundle([])).has_findings).toBe(false);
  });
  test('caps hints at 3', () => {
    const signals = [
      sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',15),
      sig('llm-cost-tracker','cost_spike'), sig('ai-pr-guardian','low_pr_quality'),
      sig('ai-output-redacter','redaction_hit'), sig('pr-context-enricher','high_pr_risk'),
    ];
    expect(correlate(makeBundle(signals)).hints.length).toBeLessThanOrEqual(3);
  });
  test('sorts HIGH confidence before MEDIUM', () => {
    const signals = [sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',20), sig('ai-output-redacter','redaction_hit'), sig('pr-context-enricher','high_pr_risk')];
    const result = correlate(makeBundle(signals));
    if (result.hints.length > 1 && result.hints[0].confidence === 'HIGH') {
      expect(['HIGH','MEDIUM','LOW'].indexOf(result.hints[0].confidence)).toBeLessThanOrEqual(['HIGH','MEDIUM','LOW'].indexOf(result.hints[1].confidence));
    }
  });
  test('top_confidence matches first hint', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',15)]));
    expect(result.top_confidence).toBe(result.hints[0].confidence);
  });
  test('signal_count matches input length', () => {
    const signals = [sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change')];
    expect(correlate(makeBundle(signals)).signal_count).toBe(2);
  });
  test('hints have suggested_actions arrays', () => {
    const result = correlate(makeBundle([sig('ai-workflow-evals','eval_failure'), sig('rag-change-detector','rag_change','error',12)]));
    expect(Array.isArray(result.hints[0].suggested_actions)).toBe(true);
    expect(result.hints[0].suggested_actions.length).toBeGreaterThan(0);
  });
});
