const styles = {
  overlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0, 0, 0, 0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  },

  modal: {
    background: "white",
    borderRadius: "0.5rem",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.2)",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    width: "95%",
    height: "90vh",
    maxHeight: "calc(100vh - 2rem)",
    maxWidth: "1600px",
    outline: "none", // focusable (tabIndex -1) so keys reach the preview; no focus ring on the frame
  },

  header: {
    backgroundColor: "#500000",
    color: "white",
    padding: "1rem 1.5rem",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },

  title: {
    fontSize: "var(--drona-text-heading)",
    fontWeight: "var(--drona-weight-strong)",
    margin: 0,
    color: "white",
  },

  closeButton: {
    fontSize: "1.5rem",
    cursor: "pointer",
    color: "white",
    padding: "0.25rem",
    lineHeight: 1,
    background: "none",
    border: "none",
  },

  minimizeButton: {
    fontSize: "1.5rem",
    cursor: "pointer",
    color: "white",
    padding: "0.25rem",
    lineHeight: 1,
    background: "none",
    border: "none",
  },

  contentContainer: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    overflow: "hidden",
    minHeight: 0,
  },

  // The generated files: everything above the output panel
  filesArea: {
    display: "flex",
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
  },

  leftPane: {
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid #dee2e6",
    backgroundColor: "white",
    minWidth: "300px",
  },
	
  leftPaneTitle: {
    padding: "0.75rem 1rem",
    backgroundColor: "#f8f9fa",
    borderBottom: "1px solid #dee2e6",
    fontSize: "var(--drona-text-data)",
    fontWeight: "var(--drona-weight-strong)",
    color: "#495057",
    display: "flex",
    alignItems: "center",
    minHeight: "50px", // Prevent height collapse
    overflow: "hidden", // Prevent container overflow
  },

  tabContainerScrollbar: {
    // Webkit browsers
    "&::-webkit-scrollbar": {
      height: "4px",
    },
    "&::-webkit-scrollbar-track": {
      backgroundColor: "transparent",
    },
    "&::-webkit-scrollbar-thumb": {
      backgroundColor: "#ced4da",
      borderRadius: "2px",
    },
    "&::-webkit-scrollbar-thumb:hover": {
      backgroundColor: "#adb5bd",
    },
  },

  tabContainer: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    flex: 1,
    overflowX: "auto",
    overflowY: "hidden",
    whiteSpace: "nowrap",
    scrollbarWidth: "thin", // Firefox
    WebkitOverflowScrolling: "touch", // iOS
  },

  configLabel: {
    marginRight: "1rem",
    fontWeight: "var(--drona-weight-strong)",
  },

  tab: {
    base: {
      padding: "0.25rem 0.75rem",
      backgroundColor: "transparent",
      border: "1px solid transparent",
      borderRadius: "0.25rem",
      cursor: "pointer",
      fontSize: "var(--drona-text-caption)",
      fontWeight: "var(--drona-weight-normal)",
      color: "#6c757d",
      transition: "all 0.2s ease",
      lineHeight: "1.2",
    },
    active: {
      padding: "0.25rem 0.75rem",
      backgroundColor: "white",
      border: "1px solid #dee2e6",
      borderRadius: "0.25rem",
      cursor: "pointer",
      fontSize: "var(--drona-text-caption)",
      fontWeight: "var(--drona-weight-strong)",
      color: "#500000",
      transition: "all 0.2s ease",
      lineHeight: "1.2",
      boxShadow: "0 1px 2px rgba(0, 0, 0, 0.1)",
    },
  },

  subtitle: {
    fontSize: "var(--drona-text-caption)",
    color: '#6c757d',
  },

  leftPaneContent: {
    padding: "1rem",
    overflowY: "auto",
    flexGrow: 1,
    backgroundColor: "white",
    display: "flex",
    flexDirection: "column",
  },

  messageAlert: {
    marginBottom: '1rem',
    fontSize: "var(--drona-text-data)",
  },

  alertTitle: {
    fontSize: "var(--drona-text-ui)",
  },

  alertList: {
    marginBottom: 0,
    paddingLeft: '1.2rem',
  },

  alertItem: {
    marginBottom: '0.25rem',
  },

  editorContainer: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    minHeight: 0, // Important for flex child
  },

  // Drag handle between the files and the output panel (the output is under the files)
  resizeHandle: {
    base: {
      height: "6px",
      flexShrink: 0,
      backgroundColor: "#dee2e6",
      cursor: "ns-resize",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
      transition: "background-color 0.2s ease",
    },
    active: {
      height: "6px",
      flexShrink: 0,
      backgroundColor: "#500000",
      cursor: "ns-resize",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
      transition: "background-color 0.2s ease",
    },
    indicator: {
      width: '30px',
      height: '2px',
      backgroundColor: 'rgba(255, 255, 255, 0.5)',
      borderRadius: '1px',
    },
  },

  // The output panel under the files: the status line, and the output while it is open
  outputPanel: {
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    backgroundColor: "#400000",
    minHeight: 0,
  },

  // The status line: state pill · context · toggle, one row, the whole line is the toggle
  outputStatusLine: {
    display: "flex",
    alignItems: "center",
    gap: "0.6rem",
    height: "34px",
    minHeight: "34px",
    padding: "0 1rem",
    backgroundColor: "#400000",
    color: "white",
    borderTop: "1px solid rgba(255, 255, 255, 0.1)",
    borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
    fontSize: "var(--drona-text-data)",
    cursor: "pointer",
    userSelect: "none",
  },

  outputStatusContext: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "rgba(255, 255, 255, 0.8)",
    fontFamily: "var(--drona-font-mono)",
  },

  // A short message replacing the context for a few seconds (e.g. after Ctrl+S)
  outputStatusNotice: {
    color: "#ffe08a",
    fontFamily: "var(--drona-font-sans)",
  },

  outputStatusHint: {
    flexShrink: 0,
    color: "rgba(255, 255, 255, 0.45)",
    fontSize: "var(--drona-text-caption)",
  },

  outputStatusToggle: {
    flexShrink: 0,
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: "var(--drona-text-caption)",
    fontWeight: "var(--drona-weight-strong)",
  },

  streamingContent: {
    fontFamily: "var(--drona-font-mono)",
    whiteSpace: "pre-wrap",
    padding: "1rem",
    overflowY: "auto",
    flexGrow: 1,
    backgroundColor: "#400000",
    color: "white",
    fontSize: "var(--drona-text-ui)",
    lineHeight: "1.6",
  },

  streamingPre: {
    margin: 0,
    fontFamily: "var(--drona-font-mono)",
    color: "white",
    width: "100%",
  },

  placeholder: {
    padding: "2rem",
    textAlign: "center",
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: "var(--drona-text-ui)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 1,
    title: {
      fontWeight: "var(--drona-weight-strong)",
      marginBottom: '0.5rem',
    },
    subtitle: {
      fontFamily: "var(--drona-font-sans)",
      fontSize: "var(--drona-text-data)",
      lineHeight: '1.5',
      color: "rgba(255, 255, 255, 0.6)",
    },
  },

  statusBadge: {
    base: {
      padding: "0.25rem 0.5rem",
      borderRadius: "0.25rem",
      fontSize: "var(--drona-text-caption)",
      fontWeight: "var(--drona-weight-strong)",
      textTransform: "uppercase",
      display: "inline-flex",
      alignItems: "center",
      gap: "0.25rem",
    },
    ready: {
      padding: "0.25rem 0.5rem",
      borderRadius: "0.25rem",
      fontSize: "var(--drona-text-caption)",
      fontWeight: "var(--drona-weight-strong)",
      textTransform: "uppercase",
      display: "inline-flex",
      alignItems: "center",
      gap: "0.25rem",
      backgroundColor: '#6c757d',
      color: 'white',
    },
  },

  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: '0 1rem',
    backgroundColor: '#f0f0f0', // same grey as the file tab bar (PreviewPanel makeColumnHeaderStyle)
    // A white highlight line under the dark output panel, so the bar reads as a separate toolbar
    borderTop: '1px solid #8c8c8c',
    boxShadow: 'inset 0 3px 0 #ffffff, inset 0 4px 6px rgba(0, 0, 0, 0.12)',
    height: '48px',
    flexShrink: 0,
  },

  button: {
    base: {
      padding: "0.5rem 1rem",
      border: "1px solid #dee2e6",
      borderRadius: "0.25rem",
      cursor: "pointer",
      marginLeft: "0.5rem",
      fontWeight: "var(--drona-weight-normal)",
      fontSize: "var(--drona-text-ui)",
      transition: "all 0.2s ease",
    },
    primary: {
      padding: "0.5rem 1rem",
      border: "1px solid maroon",
      borderRadius: "0.25rem",
      cursor: "pointer",
      marginRight: "0.5rem",
      fontWeight: "var(--drona-weight-normal)",
      fontSize: "var(--drona-text-ui)",
      transition: "all 0.2s ease",
      backgroundColor: "maroon",
      color: "white",
    },
    secondary: {
      padding: "0.5rem 1rem",
      border: "1px solid #6c757d",
      borderRadius: "0.25rem",
      cursor: "pointer",
      marginLeft: "0.5rem",
      fontWeight: "var(--drona-weight-normal)",
      fontSize: "var(--drona-text-ui)",
      transition: "all 0.2s ease",
      backgroundColor: "#6c757d",
      color: "white",
    },
  },

  // The minimized preview: a pill in the bottom right corner with the run state
  minimizedPill: {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    zIndex: 1001,
    display: "inline-flex",
    alignItems: "center",
    gap: "0.45rem",
    padding: "0.55rem 1rem",
    borderRadius: "999px",
    border: "none",
    backgroundColor: "#500000",
    color: "white",
    fontSize: "var(--drona-text-ui)",
    fontWeight: "var(--drona-weight-strong)",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
    cursor: "pointer",
    transition: "transform 0.2s ease",
  },

  minimizedIconGlyph: {
    opacity: 0.85,
  },

  minimizedSep: {
    opacity: 0.6,
  },

  minimizedDot: {
    width: "9px",
    height: "9px",
    borderRadius: "50%",
    boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.6)",
    flexShrink: 0,
  },

  minimizedState: {
    fontWeight: "var(--drona-weight-normal)",
  },
};

export { styles };
