"use client";

import { useStore } from "./StoreProvider";

/** The contact backend is not built yet: the form never claims to have sent anything. */
export function ContactForm() {
  const { toast } = useStore();
  return (
    <form className="formCard" onSubmit={(e) => { e.preventDefault(); toast("Messaging isn’t connected yet — please check back soon."); }}>
      <div className="field"><label htmlFor="cf-name">Name</label><input id="cf-name" name="name" required autoComplete="name" placeholder="Your name" /></div>
      <div className="field"><label htmlFor="cf-email">Email</label><input id="cf-email" name="email" required type="email" autoComplete="email" placeholder="you@example.com" /></div>
      <div className="field"><label htmlFor="cf-topic">Topic</label><select id="cf-topic" name="topic"><option>Product question</option><option>Order support</option><option>Returns</option><option>Partnership</option></select></div>
      <div className="field"><label htmlFor="cf-msg">Message</label><textarea id="cf-msg" name="message" required placeholder="Tell us how we can help…" /></div>
      <button className="btn btnDark" type="submit">SEND MESSAGE</button>
    </form>
  );
}
