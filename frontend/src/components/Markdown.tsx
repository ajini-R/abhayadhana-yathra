import ReactMarkdown from 'react-markdown';

/** Renders Markdown written in the CMS. Raw HTML is NOT allowed (react-markdown ignores it), so content cannot inject scripts. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-abhaya">
      <ReactMarkdown
        components={{
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">{c}</a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
