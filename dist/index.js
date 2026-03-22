"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const core = __importStar(require("@actions/core"));
const github = __importStar(require("@actions/github"));
const signals_1 = require("./signals");
const correlator_1 = require("./correlator");
const formatter_1 = require("./formatter");
async function run() {
    try {
        const inputs = {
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
        const bundle = (0, signals_1.buildSignalBundle)(inputs);
        core.info(`Signals collected: ${bundle.signals.length}`);
        for (const s of bundle.signals) {
            core.info(`  [${s.source}] ${s.type} (${s.severity})`);
        }
        const result = (0, correlator_1.correlate)(bundle);
        core.info((0, formatter_1.formatConsole)(result));
        // Job summary
        const summary = (0, formatter_1.formatJobSummary)(result);
        await core.summary.addRaw(summary).write();
        // PR comment
        const token = core.getInput('github-token');
        const postComment = core.getInput('post-comment') !== 'false';
        const context = github.context;
        if (token && postComment && bundle.pr_number) {
            const octokit = github.getOctokit(token);
            const { owner, repo } = context.repo;
            const prNumber = bundle.pr_number;
            const commentBody = (0, formatter_1.formatPRComment)(result);
            const MARKER = '<!-- ai-root-cause-hints -->';
            const { data: comments } = await octokit.rest.issues.listComments({
                owner, repo, issue_number: prNumber, per_page: 100,
            });
            const existing = comments.find((c) => c.body?.includes(MARKER));
            if (existing) {
                await octokit.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body: commentBody });
            }
            else {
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
    }
    catch (error) {
        core.setFailed(error instanceof Error ? error.message : 'Unexpected error');
    }
}
run();
