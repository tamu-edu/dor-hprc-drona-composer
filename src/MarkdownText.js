import React, { useMemo } from "react";
import MarkdownIt from "markdown-it";

// Markdown written by environment authors (CREDITS.md), shown as HTML. Text from imported
// environments is written by others, so: raw HTML is off (shown as text), images are off (no
// requests to other sites), and only https:// links are links; anything else stays plain text.
// Links open in a new tab.
const md = new MarkdownIt({ html: false, linkify: true });
md.disable("image");
md.validateLink = (url) => /^https:\/\//i.test(String(url).trim());

const renderLinkOpen = md.renderer.rules.link_open
  || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer");
  return renderLinkOpen(tokens, idx, options, env, self);
};

export function renderMarkdown(text) {
  return md.render(String(text || ""));
}

export default function MarkdownText({ text, className }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  // Safe: markdown-it escapes all text, and HTML input is turned off above
  return <div className={"drona-markdown" + (className ? " " + className : "")} dangerouslySetInnerHTML={{ __html: html }} />;
}
