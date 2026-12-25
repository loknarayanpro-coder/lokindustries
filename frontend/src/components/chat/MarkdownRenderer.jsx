import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ className, children }) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : 'text';
  const codeText = String(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-[#f5f3ed]/8 bg-[#080807]">
      <div className="flex items-center justify-between border-b border-[#f5f3ed]/8 bg-[#121210] px-3 py-2">
        <span className="font-mono text-xs text-[#7c786c]">{lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-[#a6a295] transition-colors duration-150 hover:bg-[#1a1915] hover:text-[#f5f3ed]"
        >
          {copied ? (
            <Check className="h-4 w-4 text-[#52c48a]" strokeWidth={1.5} />
          ) : (
            <Copy className="h-4 w-4" strokeWidth={1.5} />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <SyntaxHighlighter
        language={lang}
        style={oneDark}
        customStyle={{
          margin: 0,
          padding: '12px 16px',
          background: 'transparent',
          fontSize: '13px',
          lineHeight: '1.55',
        }}
        codeTagProps={{ style: { fontFamily: 'var(--font-mono)' } }}
        PreTag="div"
      >
        {codeText}
      </SyntaxHighlighter>
    </div>
  );
}

export function MarkdownRenderer({ content, isStreaming = false }) {
  return (
    <div className="jarvis-prose break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ inline, className, children, ...props }) {
            const hasLang = /language-/.test(className || '');
            const isMultiLine = String(children).includes('\n');
            if (!inline && (hasLang || isMultiLine)) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          a({ href, children, ...props }) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
                {children}
              </a>
            );
          },
        }}
      >
        {content || ''}
      </ReactMarkdown>
      {isStreaming && <span className="stream-caret" aria-hidden="true" />}
    </div>
  );
}
