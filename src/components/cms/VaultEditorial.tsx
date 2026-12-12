"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ArticleCard } from "@/lib/types";
import { Img } from "../Img";

function fmtEditorialDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function VaultEditorial({ articles }: { articles: ArticleCard[] }) {
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const a of articles) {
      const k = (a.kicker ?? "").trim();
      if (k) set.add(k);
    }
    return Array.from(set);
  }, [articles]);

  const [activeCat, setActiveCat] = useState<string>("ALL");

  const filtered = useMemo(() => {
    if (activeCat === "ALL") return articles;
    return articles.filter((a) => (a.kicker ?? "").trim().toUpperCase() === activeCat.toUpperCase());
  }, [articles, activeCat]);

  if (articles.length === 0) {
    return (
      <section className="vaultSection">
        <div className="vaultEmpty">
          <p>New editorial stories are in preparation.</p>
          <Link href="/shop/all" className="btn btnDark">Explore the collection →</Link>
        </div>
      </section>
    );
  }

  const [lead, ...rest] = filtered;
  const leadDate = fmtEditorialDate(lead?.publishedAt);

  return (
    <section className="vaultSection" aria-label="The Vault editorial stories">
      {categories.length >= 2 && (
        <div className="vaultFilterBar" role="tablist" aria-label="Editorial categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeCat === "ALL"}
            className={`vaultFilterBtn${activeCat === "ALL" ? " active" : ""}`}
            onClick={() => setActiveCat("ALL")}
          >
            All Stories ({articles.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={activeCat === cat}
              className={`vaultFilterBtn${activeCat === cat ? " active" : ""}`}
              onClick={() => setActiveCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {lead && (
        <Link href={`/article/${lead.slug}`} className="vaultLead">
          <div className="vaultLeadMedia">
            {lead.cover && <Img name={lead.cover} alt={lead.coverAlt || lead.title} priority />}
          </div>
          <div className="vaultLeadBody">
            <div className="vaultMeta">
              {lead.kicker && <span className="vaultKicker">{lead.kicker}</span>}
              {leadDate && <span>{leadDate}</span>}
              {lead.readMinutes && <span>{lead.readMinutes} min read</span>}
            </div>
            <h2>{lead.title}</h2>
            {lead.excerpt && lead.excerpt !== lead.title && <p className="vaultExcerpt">{lead.excerpt}</p>}
            <div className="vaultLeadFoot">
              {lead.author && <span className="vaultAuthor">By {lead.author}</span>}
              <span className="vaultReadLink">Read the story →</span>
            </div>
          </div>
        </Link>
      )}

      {rest.length > 0 && (
        <div className="vaultGrid">
          {rest.map((a) => {
            const d = fmtEditorialDate(a.publishedAt);
            return (
              <Link href={`/article/${a.slug}`} className="vaultCard" key={a.slug}>
                <div className="vaultCardMedia">
                  {a.cover && <Img name={a.cover} alt={a.coverAlt || a.title} />}
                </div>
                <div className="vaultCardBody">
                  <div className="vaultMeta">
                    {a.kicker && <span className="vaultKicker">{a.kicker}</span>}
                    {d && <span>{d}</span>}
                    {a.readMinutes && <span>{a.readMinutes} min read</span>}
                  </div>
                  <h3>{a.title}</h3>
                  {a.excerpt && a.excerpt !== a.title && <p className="vaultExcerpt">{a.excerpt}</p>}
                  <span className="vaultReadLink">Read story →</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
