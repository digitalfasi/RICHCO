"use client";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return <main className="adm-center"><h1>Something went wrong</h1><p>The admin hit an unexpected error. Your data is safe.</p><button className="adm-btn" onClick={reset}>Try again</button></main>;
}