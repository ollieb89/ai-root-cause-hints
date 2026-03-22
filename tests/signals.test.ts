import { parseSignals, buildSignalBundle } from '../src/signals';

describe('parseSignals', () => {
  test('parses array of valid signals', () => {
    const raw = [{ source: 'custom', type: 'eval_failure', severity: 'error' }];
    expect(parseSignals(raw)).toHaveLength(1);
  });
  test('parses single signal object', () => {
    const raw = { source: 'custom', type: 'cost_spike', severity: 'warning' };
    expect(parseSignals(raw)).toHaveLength(1);
  });
  test('returns empty for null', () => { expect(parseSignals(null)).toHaveLength(0); });
  test('returns empty for non-object', () => { expect(parseSignals('bad')).toHaveLength(0); });
  test('filters invalid items in array', () => {
    const raw = [{ source: 'custom', type: 'x', severity: 'info' }, { not: 'valid' }];
    expect(parseSignals(raw)).toHaveLength(1);
  });
  test('preserves metadata', () => {
    const raw = [{ source: 'custom', type: 'x', severity: 'info', value: 5, metadata: { key: 'val' } }];
    const result = parseSignals(raw);
    expect(result[0].metadata?.['key']).toBe('val');
  });
});

describe('buildSignalBundle', () => {
  test('creates eval_failure signal from eval-failures input', () => {
    const bundle = buildSignalBundle({ 'eval-failures': '3', 'eval-suite': 'my-suite' });
    expect(bundle.signals.some((s) => s.type === 'eval_failure')).toBe(true);
  });
  test('skips eval_failure when count is 0', () => {
    const bundle = buildSignalBundle({ 'eval-failures': '0' });
    expect(bundle.signals.some((s) => s.type === 'eval_failure')).toBe(false);
  });
  test('creates rag_change signal from rag-deletion-pct', () => {
    const bundle = buildSignalBundle({ 'rag-deletion-pct': '15.5' });
    expect(bundle.signals.some((s) => s.type === 'rag_change')).toBe(true);
  });
  test('rag_change severity is error when pct > 10', () => {
    const bundle = buildSignalBundle({ 'rag-deletion-pct': '20' });
    const sig = bundle.signals.find((s) => s.type === 'rag_change')!;
    expect(sig.severity).toBe('error');
  });
  test('rag_change severity is warning when pct <= 10', () => {
    const bundle = buildSignalBundle({ 'rag-deletion-pct': '5' });
    const sig = bundle.signals.find((s) => s.type === 'rag_change')!;
    expect(sig.severity).toBe('warning');
  });
  test('creates cost_spike signal', () => {
    const bundle = buildSignalBundle({ 'cost-spike': '3.0', 'model': 'gpt-4' });
    const sig = bundle.signals.find((s) => s.type === 'cost_spike');
    expect(sig).toBeDefined();
    expect(sig!.metadata?.['model']).toBe('gpt-4');
  });
  test('skips cost_spike when value is 0', () => {
    const bundle = buildSignalBundle({ 'cost-spike': '0' });
    expect(bundle.signals.some((s) => s.type === 'cost_spike')).toBe(false);
  });
  test('creates low_pr_quality signal when score < 60', () => {
    const bundle = buildSignalBundle({ 'pr-quality-score': '45' });
    expect(bundle.signals.some((s) => s.type === 'low_pr_quality')).toBe(true);
  });
  test('skips low_pr_quality when score >= 60', () => {
    const bundle = buildSignalBundle({ 'pr-quality-score': '75' });
    expect(bundle.signals.some((s) => s.type === 'low_pr_quality')).toBe(false);
  });
  test('low_pr_quality severity is error when score < 40', () => {
    const bundle = buildSignalBundle({ 'pr-quality-score': '30' });
    const sig = bundle.signals.find((s) => s.type === 'low_pr_quality')!;
    expect(sig.severity).toBe('error');
  });
  test('creates redaction_hit signal', () => {
    const bundle = buildSignalBundle({ 'redaction-hits': '2', 'redact-mode': 'enforce' });
    const sig = bundle.signals.find((s) => s.type === 'redaction_hit');
    expect(sig).toBeDefined();
    expect(sig!.severity).toBe('error');
  });
  test('skips redaction_hit when 0 hits', () => {
    const bundle = buildSignalBundle({ 'redaction-hits': '0' });
    expect(bundle.signals.some((s) => s.type === 'redaction_hit')).toBe(false);
  });
  test('creates high_pr_risk from risk-level=high', () => {
    const bundle = buildSignalBundle({ 'risk-level': 'high', 'complexity-score': '8' });
    expect(bundle.signals.some((s) => s.type === 'high_pr_risk')).toBe(true);
  });
  test('creates high_pr_risk from risk-level=medium', () => {
    const bundle = buildSignalBundle({ 'risk-level': 'medium' });
    expect(bundle.signals.some((s) => s.type === 'high_pr_risk')).toBe(true);
  });
  test('skips high_pr_risk when risk-level=low', () => {
    const bundle = buildSignalBundle({ 'risk-level': 'low' });
    expect(bundle.signals.some((s) => s.type === 'high_pr_risk')).toBe(false);
  });
  test('parses signals-json custom input', () => {
    const json = JSON.stringify([{ source: 'custom', type: 'my_event', severity: 'info' }]);
    const bundle = buildSignalBundle({ 'signals-json': json });
    expect(bundle.signals.some((s) => s.type === 'my_event')).toBe(true);
  });
  test('ignores invalid signals-json', () => {
    const bundle = buildSignalBundle({ 'signals-json': 'not-json' });
    expect(bundle.signals).toHaveLength(0);
  });
  test('sets pr_number from pr-number input', () => {
    const bundle = buildSignalBundle({ 'pr-number': '42' });
    expect(bundle.pr_number).toBe(42);
  });
});
