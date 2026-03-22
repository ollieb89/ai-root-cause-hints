import { formatJobSummary, formatPRComment, formatConsole } from '../src/formatter';
import { CorrelationResult } from '../src/correlator';

const noFindings: CorrelationResult = { hints: [], has_findings: false, signal_count: 3, top_confidence: null };
const withFindings: CorrelationResult = {
  has_findings: true,
  signal_count: 4,
  top_confidence: 'HIGH',
  hints: [{
    title: 'Eval failure likely caused by knowledge drift',
    explanation: 'The corpus changed significantly.',
    confidence: 'HIGH',
    signals_used: ['ai-workflow-evals/eval_failure', 'rag-change-detector/rag_change'],
    suggested_actions: ['Review deleted documents', 'Re-run evals'],
  }],
};

describe('formatJobSummary', () => {
  test('shows green when no findings', () => { expect(formatJobSummary(noFindings)).toContain('🟢'); });
  test('shows signal count when no findings', () => { expect(formatJobSummary(noFindings)).toContain('3'); });
  test('shows findings header when findings exist', () => { expect(formatJobSummary(withFindings)).toContain('🔍'); });
  test('includes hint title', () => { expect(formatJobSummary(withFindings)).toContain('knowledge drift'); });
  test('includes confidence emoji', () => { expect(formatJobSummary(withFindings)).toContain('🔴'); });
  test('includes suggested actions', () => { expect(formatJobSummary(withFindings)).toContain('Review deleted documents'); });
  test('includes signals used', () => { expect(formatJobSummary(withFindings)).toContain('ai-workflow-evals/eval_failure'); });
  test('includes branding link', () => { expect(formatJobSummary(withFindings)).toContain('ai-root-cause-hints'); });
});

describe('formatPRComment', () => {
  test('includes marker comment', () => { expect(formatPRComment(noFindings)).toContain('<!-- ai-root-cause-hints -->'); });
  test('shows no findings message', () => { expect(formatPRComment(noFindings)).toContain('No correlated failure patterns'); });
  test('shows findings count when findings exist', () => { expect(formatPRComment(withFindings)).toContain('1'); });
  test('includes hint title in comment', () => { expect(formatPRComment(withFindings)).toContain('knowledge drift'); });
  test('includes suggested actions', () => { expect(formatPRComment(withFindings)).toContain('Re-run evals'); });
});

describe('formatConsole', () => {
  test('shows checkmark when no findings', () => { expect(formatConsole(noFindings)).toContain('✅'); });
  test('shows X when findings exist', () => { expect(formatConsole(withFindings)).toContain('❌'); });
  test('shows hint count', () => { expect(formatConsole(withFindings)).toContain('1'); });
  test('shows hint confidence', () => { expect(formatConsole(withFindings)).toContain('HIGH'); });
  test('shows suggested actions in console', () => { expect(formatConsole(withFindings)).toContain('Review deleted documents'); });
});
