"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (<main><div className="empty" style={{ padding: "120px 20px" }}><h2>Something went wrong.</h2><p>Please try again in a moment.</p><button className="btn btnDark" onClick={reset}>Try again</button></div></main>);
}