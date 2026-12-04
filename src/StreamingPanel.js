import React from 'react';
import { ariaKeys, shortcutLabel, withShortcut } from './shortcuts';

// The preview's output: a panel under the generated files. Its first row is the status line
// (state pill, one line of context, open/fold toggle), always visible; the output itself is
// below it while the panel is open. Before Run it is only the status line; Run opens it
// (SplitScreenModal decides when).

// The run states' colours, shared by the status pill and the minimized preview
export const STATUS_COLORS = {
  submitting: { bg: '#ffc107', color: '#000' },
  running: { bg: '#007bff', color: '#fff' },
  completed: { bg: '#28a745', color: '#fff' },
  failed: { bg: '#dc3545', color: '#fff' },
};
export const READY_COLOR = '#6c757d';

export const StatusBadge = ({ status, styles }) => {
  if (!status || status === 'idle') {
    return <span style={styles.statusBadge.ready}>Ready</span>;
  }

  const config = STATUS_COLORS[status] || { bg: READY_COLOR, color: '#fff' };

  return (
    <span style={{ ...styles.statusBadge.base, backgroundColor: config.bg, color: config.color }}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
};

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

// The output's lines without ANSI codes and without empty lines
export const outputTextLines = (outputLines) =>
  (outputLines || [])
    .join('\n')
    .split('\n')
    .map((line) => line.replace(ANSI, '').trim())
    .filter(Boolean);

// A long path shortened in the middle, so its start and its last folders stay readable
export const shortenMiddle = (text, max = 70) => {
  if (!text || text.length <= max) return text || '';
  const keep = max - 1;
  const head = Math.ceil(keep * 0.4);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
};

// The status line's context: before Run where Run writes the files; after Run the number of
// output lines, or (folded) the last one
export const statusContext = ({ status, runLocation, lines, isOpen }) => {
  const started = status && status !== 'idle';
  if (!started) {
    return runLocation
      ? { text: `Run writes the files to ${shortenMiddle(runLocation)} and submits the job`,
          title: `Run writes the files to ${runLocation} and submits the job` }
      : { text: 'Press Run to submit the job', title: '' };
  }
  if (lines.length === 0) return { text: status === 'submitting' ? 'starting…' : 'no output yet', title: '' };
  const count = `${lines.length} line${lines.length === 1 ? '' : 's'}`;
  if (isOpen) return { text: count, title: '' };
  const last = lines[lines.length - 1];
  return { text: `${count} · ${last}`, title: last };
};

const StreamingContent = ({ status, htmlOutput, outputLines, styles }) => {
  if (status === 'running' || status === 'completed' || status === 'failed') {
    return htmlOutput ? (
      <div style={styles.streamingPre} dangerouslySetInnerHTML={{ __html: htmlOutput }} />
    ) : (
      <pre style={styles.streamingPre}>
        {outputLines && outputLines.length > 0 ? outputLines.join('') : 'Starting job execution...'}
      </pre>
    );
  }
  if (status === 'submitting') {
    return <pre style={styles.streamingPre}>Starting job execution...</pre>;
  }
  return (
    <div style={styles.placeholder.subtitle}>
      The output of the job scripts appears here when you press Run.
    </div>
  );
};

const StreamingPanel = ({
  heightPercent = 40,
  status,
  htmlOutput,
  outputLines,
  contentRef,
  onContentScroll,
  styles,
  runLocation = '',
  isFullscreen = false,
  isOpen = false,
  onToggle,
  notice = '',
}) => {
  const lines = outputTextLines(outputLines);
  const context = statusContext({ status, runLocation, lines, isOpen });
  const started = !!status && status !== 'idle';

  const lineStyle = isFullscreen
    ? { ...styles.outputStatusLine, height: '30px', minHeight: '30px', padding: '0 12px' }
    : styles.outputStatusLine;

  const contentStyle = isFullscreen
    ? { ...styles.streamingContent, padding: '0.5rem 0.75rem', fontSize: "var(--drona-text-data)" }
    : styles.streamingContent;

  return (
    <div
      className="drona-output-panel"
      style={isOpen ? { ...styles.outputPanel, height: `${heightPercent}%` } : styles.outputPanel}
    >
      <div
        style={lineStyle}
        onClick={onToggle}
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Fold the output' : 'Show the output'}
        title={withShortcut(isOpen ? 'Fold the output' : 'Show the output', 'output')}
        aria-keyshortcuts={ariaKeys('output')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle?.(); }
        }}
      >
        <StatusBadge status={status} styles={styles} />
        {notice
          ? <span style={{ ...styles.outputStatusContext, ...styles.outputStatusNotice }} role="status">{notice}</span>
          : <span style={styles.outputStatusContext} title={context.title || undefined}>{context.text}</span>}
        {!started && (
          <span style={styles.outputStatusHint}>{shortcutLabel('run')} to run</span>
        )}
        {isFullscreen && (
          <span style={styles.outputStatusHint}>⊞ split editor · drag dividers to resize · {shortcutLabel('back')} to exit fullscreen</span>
        )}
        <span style={styles.outputStatusToggle} aria-hidden="true">
          {isOpen ? '▾ Fold' : '▴ Show output'}
        </span>
      </div>
      {isOpen && (
        <div style={contentStyle} ref={contentRef} onScroll={onContentScroll}>
          <StreamingContent
            status={status}
            htmlOutput={htmlOutput}
            outputLines={outputLines}
            styles={styles}
          />
        </div>
      )}
    </div>
  );
};

export default StreamingPanel;
