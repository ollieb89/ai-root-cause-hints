import * as core from '@actions/core';
import * as github from '@actions/github';
import { buildSignalBundle } from './signals';
import { correlate } from './correlator';
import { formatJobSummary, formatPRComment, formatConsole } from './formatter';

async function run(): Promise<void> {
  try {
    const inputs: Record<string, string> = {
      'eval-failures': core.getInput('eval-failures'),
      'eval-suite': core.getInput('eval-suite'),
      'rag-deletion-pct': core.getInput('rag-deletion-pct'),
      'rag-path': core.getInput('rag-path'),
      'cost-spike': core.getInput('cost-spike'),
      'model': core.getInput('model'),
      'pr-quality-score': core.getInput('pr-quality-score'),
      'redaction-hits': core.getInput('redaction-hits'),
      'redact-mode': core.getInput('redact-mode'),
      'risk-level': core.getInput('risk-level'),
      'complexity-score': core.getInput('complexity-score'),
      'signals-json': core.getInput('signals-json'),
      'pr-number': core.getInput('pr-number'),
    };

    const bundle = buildSignalBundle(inputs);
    core.info(`Signals collected: ${bundle.signals.length}`);
    for (const s of bundle.signals) {
      core.info(`  [${s.source}] ${s.type} (${s.severity})`);
    }

    const result = correlate(bundle);
    core.info(formatConsole(result));

    // Job summary
    const summary = formatJobSummary(result);
    await core.summary.addRaw(summary).write();

    // PR comment
    const token = core.getInput('github-token');
    const postComment = core.getInput('post-comment') !== 'false';
    const context = github.context;

    if (token && postComment && bundle.pr_number) {
      const octokit = github.getOctokit(token);
      const { owner, repo } = context.repo;
      const prNumber = bundle.pr_number;
      const commentBody = formatPRComment(result);
      const MARKER = '<!-- ai-root-cause-hints -->';

      const { data: comments } = await octokit.rest.issues.listComments({
        owner, repo, issue_number: prNumber, per_page: 100,
      });
      const existing = comments.find((c) => c.body?.includes(MARKER));

      if (existing) {
        await octokit.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body: commentBody });
      } else {
        await octokit.rest.issues.createComment({ owner, repo, issue_number: prNumber, body: commentBody });
      }
    }

    // Outputs
    core.setOutput('hints-count', result.hints.length);
    core.setOutput('has-findings', result.has_findings);
    core.setOutput('top-confidence', result.top_confidence ?? 'none');
    core.setOutput('signal-count', result.signal_count);

    if (result.has_findings && core.getInput('fail-on-findings') === 'true') {
      core.setFailed(`AI Root Cause Hints: ${result.hints.length} failure pattern(s) detected`);
    }

  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : 'Unexpected error');
  }
}

run();
