import React from 'react';

const StatusBadge = ({ status, styles }) => {
  if (!status || status === 'idle') {
    return <span style={styles.statusBadge.ready}>Ready</span>;
  }

  const statusConfig = {
    submitting: { bg: '#ffc107', color: '#000' },
    running: { bg: '#007bff', color: '#fff' },
    completed: { bg: '#28a745', color: '#fff' },
    failed: { bg: '#dc3545', color: '#fff' }
  };

  const config = statusConfig[status] || { bg: '#6c757d', color: '#fff' };

  return (
    <span style={{ ...styles.statusBadge.base, backgroundColor: config.bg, color: config.color }}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
};

// After a successful Run: open the new workflow in Manage. A real link, so it can also be
// copied or opened in a new tab; a plain click switches in this window.
const OpenInManageLink = ({ manageLink }) => (
  <a
    href={manageLink.href}
    className="drona-open-manage"
    title="Show this workflow's jobs, status and output in Manage mode"
    onClick={(e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      manageLink.onOpen();
    }}
    style={{
      color: '#fff',
      background: 'rgba(255,255,255,0.14)',
      border: '1px solid rgba(255,255,255,0.35)',
      borderRadius: '999px',
      padding: '1px 10px',
      fontSize: 'var(--drona-text-caption)',
      fontWeight: 'var(--drona-weight-strong)',
      textDecoration: 'none',
      whiteSpace: 'nowrap',
    }}
  >
    Open in Manage &rarr;
  </a>
);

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

  return (
    <div style={styles.placeholder}>
      <div style={styles.placeholder.title}>Live Output Stream</div>
      <div style={styles.placeholder.subtitle}>
        Output will appear here in real time once the generated scripts run.
      </div>
    </div>
  );
};

const StreamingPanel = ({
  leftWidth,
  status,
  htmlOutput,
  outputLines,
  contentRef,
  styles,
  isFullscreen = false,
  isCollapsed = false,
  onToggleCollapse,
  manageLink = null,
}) => {
  if (isCollapsed) {
    return (
      <div
        style={{
          ...styles.rightPane,
          width: '28px',
          minWidth: '28px',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          borderLeft: '1px solid rgba(255,255,255,0.1)',
        }}
        onClick={onToggleCollapse}
        title="Show output"
      >
        <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '18px', userSelect: 'none', fontWeight: '300', letterSpacing: '-2px' }}>«</span>
      </div>
    );
  }

  const titleStyle = isFullscreen
    ? { ...styles.rightPaneTitle, padding: '0 12px', height: '32px', minHeight: '32px' }
    : styles.rightPaneTitle;

  const contentStyle = isFullscreen
    ? { ...styles.streamingContent, padding: '0.5rem 0.75rem', fontSize: "var(--drona-text-data)" }
    : styles.streamingContent;

  return (
    <div style={{ ...styles.rightPane, width: `${100 - leftWidth}%` }}>
      <div style={titleStyle}>
        <span>Live Output</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {manageLink && <OpenInManageLink manageLink={manageLink} />}
          {!isFullscreen && <StatusBadge status={status} styles={styles} />}
          <button
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontSize: "var(--drona-text-ui)", padding: '0 2px', lineHeight: 1 }}
            onClick={onToggleCollapse}
            title="Hide output"
            onMouseOver={(e) => e.currentTarget.style.color = 'white'}
            onMouseOut={(e) => e.currentTarget.style.color = 'rgba(255,255,255,0.7)'}
          >»</button>
        </div>
      </div>
      <div style={contentStyle} ref={contentRef}>
        <StreamingContent
          status={status}
          htmlOutput={htmlOutput}
          outputLines={outputLines}
          styles={styles}
        />
      </div>
    </div>
  );
};

export default StreamingPanel;
