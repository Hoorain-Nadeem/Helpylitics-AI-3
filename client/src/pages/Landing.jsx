import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motion, useScroll, useSpring } from 'framer-motion';
import { ArrowRight, Sparkles, Bell, HandHeart, MessageSquare, CheckCircle2, Trophy, ChevronsDown } from 'lucide-react';
import WorldScene from '../components/WorldScene';
import ThemeToggle from '../components/ThemeToggle';
import Avatar from '../components/Avatar';
import { useTheme } from '../context/ThemeContext';
import api from '../api';

gsap.registerPlugin(ScrollTrigger);

/* ==================================================================
   THE STORY: one real request, from "I'm stuck" to "solved and rewarded".
   Each chapter is a screen from the product doing one step; you dive through it into the next.
   E[k] = timeline time when chapter k starts arriving. Same rhythm for every chapter:
     E..E+1.4   screen zooms in from the centre      E+1.0   caption in
     E+1.2..3.4 the screen performs its step          E+3.6   caption out
     E+3.8      zoom through the screen into the next chapter (rings expand)
   CHAPTERS drives the header highlight, the side dots, jump links AND the 3D camera.
   ================================================================== */
const E = [0, 1.6, 6.0, 10.4, 14.8, 19.2, 23.6, 28.0];
const CHAPTERS = [
  { key: 'home', label: 'Home', nav: '' },
  { key: 'ask', label: 'Ask', nav: 'journey' },
  { key: 'match', label: 'Get matched', nav: 'journey' },
  { key: 'offer', label: 'Offer help', nav: 'journey' },
  { key: 'chat', label: 'Talk live', nav: 'journey' },
  { key: 'solved', label: 'Solved', nav: 'trust' },
  { key: 'rank', label: 'Rank and insights', nav: 'trust' },
  { key: 'join', label: 'Join', nav: 'community' },
].map((c, i) => ({ ...c, start: i === 0 ? 0 : E[i] + 0.8, stop: i === 0 ? 0 : i === 7 ? E[i] + 2.8 : E[i] + 3.4 }));
const MIDS = E.map((e, i) => (i === 0 ? 0 : e + 2.4)); // where the 3D camera rests at each cluster

const CAPTIONS = {
  1: ['Ask in plain words', 'Type what is wrong. AI picks the category, tags and urgency as you write, and you apply it all in one click.'],
  2: ['The right people hear about it', 'Helpers with matching skills are notified live the moment a request fits what they know.'],
  3: ['A helper steps up', 'One tap on "I can help". AI even drafts a friendly first message so nobody stares at a blank box.'],
  4: ['Talk it through, live', 'Messages arrive in real time, right from the request. No switching apps.'],
  5: ['Mark it solved. Build trust.', 'Pick who solved it. They earn points and +5 trust, so good help is easy to spot.'],
  6: ['Climb the leaderboard', 'Points rank the best helpers, badges reward consistency, and AI Center shows where help is needed next.'],
};

/* ---------------- building blocks ---------------- */
const Win = ({ title, children }) => (
  <div className="lp-win">
    <div className="lp-win-bar"><i /><i /><i /><span>{title}</span></div>
    <div className="lp-body">{children}</div>
  </div>
);
const Swap = ({ pre, post, className = '' }) => <span className={`ov ${className}`}><span className="pre">{pre}</span><span className="post">{post}</span></span>;
const Cap = ({ k }) => (
  <div className={`lp-cap lp-cap-${k}`}>
    <div className="lp-cap-step">Step {k} of 6</div>
    <h3>{CAPTIONS[k][0]}</h3>
    <p>{CAPTIONS[k][1]}</p>
  </div>
);
const heroContainer = { hidden: {}, show: { transition: { staggerChildren: 0.12, delayChildren: 0.1 } } };
const heroItem = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } } };

function useReducedMotion() {
  const [r, setR] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia('(prefers-reduced-motion: reduce)'); const f = () => setR(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return r;
}

const RING_C = 2 * Math.PI * 40;

/* ================================================================== */
export default function Landing() {
  const reduce = useReducedMotion();
  const { dark } = useTheme();
  const root = useRef(null);
  const tlRef = useRef(null);
  const lastIdx = useRef(0);
  const sceneScroll = useRef({ t: 0 }); // shared clock with Three.js
  const [active, setActive] = useState(0);
  const [stats, setStats] = useState({ members: 1280, requests: 3420, solved: 2915, helpers: 460 });
  const lite = typeof window !== 'undefined' && window.innerWidth < 768;

  useEffect(() => { api.get('/stats').then((r) => { if (r.data.members > 5) setStats(r.data); }).catch(() => {}); }, []);
  useEffect(() => { if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'; window.scrollTo(0, 0); }, []);

  const { scrollYProgress } = useScroll();
  const progressX = useSpring(scrollYProgress, { stiffness: 120, damping: 25, restDelta: 0.001 });

  // Jump to a chapter: map its stop time onto the pinned scroll range.
  const goTo = useCallback((key) => {
    const tl = tlRef.current; const st = tl?.scrollTrigger;
    if (!tl || !st) { document.getElementById(key)?.scrollIntoView({ behavior: 'smooth' }); return; }
    const c = CHAPTERS.find((x) => x.key === key);
    window.scrollTo({ top: st.start + (c.stop / tl.duration()) * (st.end - st.start), behavior: 'smooth' });
  }, []);
  const jump = (key) => (e) => { e.preventDefault(); goTo(key); };

  useEffect(() => {
    if (reduce) return undefined;
    const small = window.innerWidth < 768;

    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(root.current);
      gsap.set('.lp-ring', { scale: 0.2, opacity: 0 });
      q('.jn-count').forEach((el) => { el.textContent = '0'; });

      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: '.lp-stage', start: 'top top', end: small ? '+=1000%' : '+=1250%', pin: true, scrub: 0.8, anticipatePin: 1, invalidateOnRefresh: true,
          onUpdate: (self) => {
            const t = self.progress * tl.duration();
            sceneScroll.current.t = t;
            let idx = 0; CHAPTERS.forEach((c, i) => { if (t >= c.start) idx = i; });
            if (idx !== lastIdx.current) { lastIdx.current = idx; setActive(idx); }
          },
        },
      });
      tlRef.current = tl;

      /* ----- zoom-through helpers ----- */
      const into = (k, at) => tl.fromTo(`.lp-s-${k}`, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.4, ease: 'power2.out' }, at);
      const out = (k, at) => tl
        .to(`.lp-s-${k}`, { scale: 9, opacity: 0, duration: 1.4, ease: 'power2.in' }, at)
        .to(`.lp-ring-${k + 1}`, { keyframes: [{ scale: 1.3, opacity: 0.5, duration: 0.7, ease: 'power1.in' }, { scale: 3.6, opacity: 0, duration: 0.7, ease: 'power1.in' }], stagger: 0.12 }, at);
      const capIn = (k) => tl.fromTo(`.lp-cap-${k}`, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.5 }, E[k] + 1.0);
      const capOut = (k) => tl.to(`.lp-cap-${k}`, { opacity: 0, y: -20, duration: 0.4 }, E[k] + 3.6);
      const swap = (k, at) => tl.to(`.lp-s-${k} .pre`, { opacity: 0, duration: 0.25 }, at).fromTo(`.lp-s-${k} .post`, { opacity: 0 }, { opacity: 1, duration: 0.25 }, at);
      const pop = (sel, at, ease = 'back.out(2.5)') => tl.fromTo(sel, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease }, at);
      const press = (sel, at) => tl.fromTo(sel, { scale: 1 }, { scale: 0.93, duration: 0.15, yoyo: true, repeat: 1 }, at);
      const type = (sel, at, dur = 0.7) => tl.fromTo(sel, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: dur }, at);

      /* 0 HOME: dive into the community network */
      tl.to('.lp-s-0', { scale: 7, duration: 1.6, ease: 'power2.in' }, 0.8)
        .to('.lp-s-0', { opacity: 0, duration: 0.9, ease: 'power1.in' }, 1.4)
        .set('.lp-hero-actions', { pointerEvents: 'none' }, 1.2)
        .to('.lp-ring-1', { keyframes: [{ scale: 1.3, opacity: 0.5, duration: 0.7, ease: 'power1.in' }, { scale: 3.6, opacity: 0, duration: 0.7, ease: 'power1.in' }], stagger: 0.12 }, 0.9);

      /* 1 ASK: type the problem, AI fills category / urgency / tags, apply, post */
      let e = E[1]; into(1, e); capIn(1);
      type('.t-title', e + 1.2, 0.6); type('.t-desc', e + 1.7, 0.7);
      tl.fromTo('.ai-row', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.18 }, e + 2.3);
      press('.apply-btn', e + 2.9); press('.post-btn', e + 3.2);
      capOut(1); out(1, e + 3.8);

      /* 2 MATCH: a live notification reaches a helper whose skills fit */
      e = E[2]; into(2, e); capIn(2);
      tl.fromTo('.toast-lp', { x: 60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, e + 1.4);
      pop('.bell-badge', e + 1.7);
      tl.fromTo('.match-card', { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, e + 2.0);
      pop('.match-chip', e + 2.7);
      capOut(2); out(2, e + 3.8);

      /* 3 OFFER: "I can help", status moves on, the helper appears, AI drafts the first message */
      e = E[3]; into(3, e); capIn(3);
      press('.help-btn', e + 1.6); swap(3, e + 1.9); pop('.offered', e + 2.0);
      tl.fromTo('.helper-row', { x: 30, opacity: 0 }, { x: 0, opacity: 1, duration: 0.4 }, e + 2.3);
      type('.draft', e + 2.7, 0.7); press('.send-msg', e + 3.3);
      capOut(3); out(3, e + 3.8);

      /* 4 CHAT: real-time messages */
      e = E[4]; into(4, e); capIn(4);
      tl.fromTo('.lp-bubble', { opacity: 0, y: 14, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, stagger: 0.6, ease: 'power2.out' }, e + 1.2)
        .fromTo('.typing', { opacity: 0 }, { opacity: 1, duration: 0.2 }, e + 2.1)
        .to('.typing', { opacity: 0, duration: 0.2 }, e + 2.75);
      capOut(4); out(4, e + 3.8);

      /* 5 SOLVED: author picks the helper; status flips; trust ring fills; points and trust awarded */
      e = E[5]; into(5, e); capIn(5);
      const trust = { v: 87 };
      const ring = q('.ring-fg')[0]; const num = q('.ring-num')[0];
      const setRing = () => { ring.setAttribute('stroke-dasharray', `${(trust.v / 100) * RING_C} ${RING_C}`); num.textContent = Math.round(trust.v); };
      setRing();
      press('.solve-btn', e + 1.6); swap(5, e + 1.9); pop('.solved-note', e + 2.0);
      tl.to(trust, { v: 92, duration: 0.8, ease: 'power2.out', onUpdate: setRing }, e + 2.1)
        .fromTo('.pts-pop', { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 }, e + 2.1);
      pop('.trust-pop', e + 2.5);
      capOut(5); out(5, e + 3.8);

      /* 6 RANK: points count up, the helper climbs the board; AI Center bars grow */
      e = E[6]; into(6, e); capIn(6);
      const pts = { v: 95 }; const ptsEl = q('.lb-pts')[0];
      ptsEl.textContent = 95;
      tl.to(pts, { v: 110, duration: 0.9, onUpdate: () => { ptsEl.textContent = Math.round(pts.v); } }, e + 1.2)
        .fromTo('.lb-row', { y: (i, el) => Number(el.dataset.from) }, { y: 0, duration: 0.9, ease: 'power2.inOut' }, e + 2.0);
      pop('.badge-pop', e + 2.8);
      tl.fromTo('.ai-bar', { scaleX: 0 }, { scaleX: 1, duration: 0.8, stagger: 0.2 }, e + 1.4)
        .fromTo('.ai-sug', { opacity: 0 }, { opacity: 1, duration: 0.4 }, e + 2.8);
      capOut(6); out(6, e + 3.8);

      /* 7 JOIN: the whole community, live numbers, one call to action */
      e = E[7]; into(7, e);
      tl.fromTo('.jn-ring', { scale: 3, opacity: 0 }, { scale: 1, opacity: 0.35, duration: 1.4, stagger: 0.15, ease: 'power2.out' }, e)
        .fromTo('.jn-item', { opacity: 0, y: 30, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.6, stagger: 0.3, ease: 'power2.out' }, e + 1.2);
      q('.jn-count').forEach((el, i) => {
        const o = { v: 0 };
        tl.to(o, { v: Number(el.dataset.end), duration: 1.1, onUpdate: () => { el.textContent = Math.round(o.v).toLocaleString(); } }, e + 1.7 + i * 0.15);
      });
      tl.set('.jn-cta', { pointerEvents: 'auto' }, e + 2.7).to({}, { duration: 1.4 }, e + 2.8);
    }, root);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);
    return () => { window.removeEventListener('load', refresh); tlRef.current = null; ctx.revert(); };
  }, [reduce, stats]);

  const nav = CHAPTERS[active].nav;
  const navCls = (id) => (nav === id ? 'on' : '');
  const sp = (k, extra = '') => ({ className: `lp-s lp-s-${k} ${extra}`.trim(), ...(!reduce && active !== k && { inert: '' }) });

  return (
    <div ref={root} className={`lp ${reduce ? 'static-mode' : ''}`}>
      <motion.div style={{ scaleX: progressX }} className="lp-progress" />

      <header className="lp-top">
        <Link to="/" className="logo" style={{ padding: 0 }}><i>H</i> Helplytics AI</Link>
        <nav aria-label="Main" className="lp-nav">
          <a href="#ask" onClick={jump('ask')} className={navCls('journey')}>How it works</a>
          <a href="#solved" onClick={jump('solved')} className={navCls('trust')}>Trust and rank</a>
          <a href="#join" onClick={jump('join')} className={navCls('community')}>Community</a>
        </nav>
        <div className="row">
          <ThemeToggle />
          <Link to="/auth" className="btn sm lp-login">Log in</Link>
          <Link to="/auth?mode=signup" className="btn sm primary">Get started</Link>
        </div>
      </header>

      <div className="lp-stage">
        {!reduce && <WorldScene scrollRef={sceneScroll} mids={MIDS} dark={dark} lite={lite} />}

        {!reduce && (
          <>
            <nav className="lp-dots" aria-label="Chapters">
              {CHAPTERS.map((c, i) => (
                <button key={c.key} type="button" className={`lp-dot ${active === i ? 'on' : ''}`} aria-label={`Go to ${c.label}`} aria-current={active === i ? 'step' : undefined} onClick={() => goTo(c.key)}>
                  <span className="lbl">{c.label}</span>
                </button>
              ))}
            </nav>
            <div className="lp-rings" aria-hidden="true">
              {[1, 2, 3, 4, 5, 6, 7].map((g) => [0, 1, 2, 3].map((i) => <div key={`${g}-${i}`} className={`lp-ring lp-ring-${g}`} />))}
            </div>
          </>
        )}

        {/* 0 HOME */}
        <section id="home" aria-label="Home" {...sp(0)}>
          <div className="lp-hero">
            <motion.div variants={heroContainer} initial="hidden" animate="show" className="lp-hero-copy">
              <motion.span variants={heroItem} className="chip brand"><Sparkles size={13} /> Community support, powered by AI</motion.span>
              <motion.h1 variants={heroItem}>Get unstuck faster. Help someone else do the same.</motion.h1>
              <motion.p variants={heroItem} className="hero-sub">Post a request, get matched with people who have the skills, solve it together, and build a trust score others can see.</motion.p>
              <motion.div variants={heroItem} className="row lp-hero-actions">
                <Link to="/auth?mode=signup" className="btn primary lg">Post your first request</Link>
                <Link to="/auth?mode=signup" className="btn lg">Become a helper</Link>
              </motion.div>
              <motion.p variants={heroItem} className="small muted lp-cue"><ChevronsDown size={16} /> Scroll to follow one request from stuck to solved</motion.p>
            </motion.div>
            {reduce && <div className="lp-hero-vis"><WorldScene scrollRef={sceneScroll} mids={MIDS} dark={dark} still /></div>}
          </div>
        </section>

        {/* 1 ASK */}
        <section id="ask" aria-label="Ask" {...sp(1)}>
          <Win title="Helplytics · New request">
            <div className="lp-grid2">
              <div className="stack">
                <div><div className="small muted">Title</div><div className="lp-input"><span className="t-title">React useEffect runs twice</span></div></div>
                <div><div className="small muted">Description</div><div className="lp-input tall"><span className="t-desc">Urgent: my effect fires two times and I need it fixed before tomorrow’s demo.</span></div></div>
                <span className="btn primary post-btn">Post request</span>
              </div>
              <div className="card stack">
                <div className="row between"><div className="row lp-brandtext"><Sparkles size={16} /> AI suggestions</div><span className="btn sm apply-btn">Apply all</span></div>
                <div className="row ai-row"><span className="chip brand">Web Development</span><span className="chip urg-High">High urgency</span></div>
                <div className="ai-row"><div className="small muted">Suggested tags</div><div className="row"><span className="chip mint">+ react</span><span className="chip mint">+ javascript</span></div></div>
                <div className="ai-row lp-hide-sm"><div className="small muted">Make it easier to answer</div><p className="small">Mention the exact error message or where you are stuck.</p></div>
              </div>
            </div>
          </Win>
          <Cap k={1} />
        </section>

        {/* 2 MATCH */}
        <section id="match" aria-label="Get matched" {...sp(2)}>
          <Win title="Helplytics · Dashboard · Ayesha (helper)">
            <div className="lp-rel">
              <div className="row between"><b>Requests that match your skills</b><span className="lp-bell"><Bell size={18} /><span className="count bell-badge">1</span></span></div>
              <div className="stack" style={{ marginTop: 12 }}>
                <div className="card req match-card">
                  <div className="row"><span className="chip urg-High">High urgency</span><span className="chip brand">Open</span><span className="chip">Web Development</span><span className="chip mint match-chip">Matches your skill: react</span></div>
                  <h3>React useEffect runs twice</h3>
                  <p className="muted small">Urgent: my effect fires two times and I need it fixed before tomorrow’s demo.</p>
                </div>
                <div className="card req lp-dim lp-hide-sm"><div className="row"><span className="chip urg-Medium">Medium urgency</span><span className="chip">DevOps &amp; Cloud</span></div><h3>Docker build fails on M1</h3></div>
              </div>
              <div className="lp-toast toast-lp" role="status"><Bell size={15} /> New request matches your skills</div>
            </div>
          </Win>
          <Cap k={2} />
        </section>

        {/* 3 OFFER */}
        <section id="offer" aria-label="Offer help" {...sp(3)}>
          <Win title="Helplytics · Request · React useEffect runs twice">
            <div className="lp-grid2 wide-left">
              <div className="stack">
                <div className="row"><span className="chip urg-High">High urgency</span><Swap pre={<span className="chip brand">open</span>} post={<span className="chip amber">in progress</span>} /><span className="chip">react</span></div>
                <div className="row"><span className="btn primary help-btn"><HandHeart size={16} /> I can help</span><span className="chip mint offered">You offered to help</span></div>
                <div className="card stack lp-tight">
                  <div className="row lp-brandtext"><Sparkles size={16} /> AI summary</div>
                  <div className="small muted">Suggested first message</div>
                  <p className="small lp-draftbox"><span className="draft">Hi Sara, I saw your request “React useEffect runs twice”. I have experience with react. Want to hop on a quick chat so I can help?</span></p>
                  <span className="btn sm send-msg"><MessageSquare size={14} /> Send as message</span>
                </div>
              </div>
              <div className="card flat">
                <div style={{ padding: '14px 16px 4px' }}><b>Helpers (<Swap className="lp-inline" pre="0" post="1" />)</b></div>
                <div className="li helper-row"><Avatar name="Ayesha Khan" size={34} /><div className="grow"><b>Ayesha Khan</b><div className="small muted">Trust 87</div></div></div>
                <p className="muted small lp-hide-sm" style={{ padding: '4px 16px 14px' }}>Skill-matched helpers appear here.</p>
              </div>
            </div>
          </Win>
          <Cap k={3} />
        </section>

        {/* 4 CHAT */}
        <section id="chat" aria-label="Talk live" {...sp(4)}>
          <Win title="Helplytics · Messages · Sara">
            <div className="lp-thread">
              <div className="bubble mine lp-bubble">Hi Sara, I saw your request. Want to hop on a quick chat so I can help?</div>
              <div className="bubble lp-bubble">Yes please! Free for a quick call now.</div>
              <div className="bubble mine lp-bubble">Found it: React StrictMode runs effects twice in development. Add a cleanup and it behaves.</div>
              <div className="ov lp-last"><div className="bubble lp-bubble">That fixed it. Thank you!</div><div className="bubble typing" aria-hidden="true"><span className="dots"><i /><i /><i /></span></div></div>
            </div>
          </Win>
          <Cap k={4} />
        </section>

        {/* 5 SOLVED */}
        <section id="solved" aria-label="Solved" {...sp(5)}>
          <Win title="Helplytics · Request · author view">
            <div className="lp-grid2">
              <div className="stack">
                <div className="row"><Swap pre={<span className="chip amber">in progress</span>} post={<span className="chip mint">solved</span>} /><span className="chip urg-High">High urgency</span></div>
                <h3>React useEffect runs twice</h3>
                <div className="card flat">
                  <div className="li"><Avatar name="Ayesha Khan" size={34} /><div className="grow"><b>Ayesha Khan</b><div className="small muted">Helper</div></div>
                    <Swap pre={<span className="btn sm success solve-btn">Solved by</span>} post={<span className="chip mint">Solved</span>} /></div>
                </div>
                <p className="small chip mint solved-note"><CheckCircle2 size={14} /> Solved with help from Ayesha Khan</p>
              </div>
              <div className="card stack lp-center">
                <div className="ring" role="img" aria-label="Trust score">
                  <svg viewBox="0 0 100 100" width="96" height="96"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--soft)" strokeWidth="9" /><circle className="ring-fg" cx="50" cy="50" r="40" fill="none" stroke="var(--brand)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${0.92 * RING_C} ${RING_C}`} transform="rotate(-90 50 50)" /></svg>
                  <b className="ring-num">92</b>
                </div>
                <div className="small muted">Ayesha’s trust score</div>
                <div className="row" style={{ justifyContent: 'center' }}><span className="chip mint pts-pop">+15 points</span><span className="chip brand trust-pop">+5 trust</span></div>
              </div>
            </div>
          </Win>
          <Cap k={5} />
        </section>

        {/* 6 RANK */}
        <section id="rank" aria-label="Rank and insights" {...sp(6)}>
          <Win title="Helplytics · Leaderboard and AI Center">
            <div className="lp-grid2">
              <div className="card flat lp-lb">
                <div className="lp-lb-head row between"><b className="row"><Trophy size={16} color="#C9930A" /> Leaderboard</b><span className="small muted">points</span></div>
                <div className="lp-lb-grid">
                  <div className="lp-lb-ranks">{[1, 2, 3, 4].map((n) => <span key={n}>{n}</span>)}</div>
                  <div className="lp-lb-rows">
                    <div className="lb-row" data-from="88"><Avatar name="Ayesha Khan" size={28} /><b className="grow">Ayesha</b><span className="chip brand badge-pop">Trusted Mentor</span><b className="lb-pts">110</b></div>
                    <div className="lb-row" data-from="-44"><Avatar name="Omar Farooq" size={28} /><span className="grow">Omar</span><b>104</b></div>
                    <div className="lb-row" data-from="-44"><Avatar name="Hira Ali" size={28} /><span className="grow">Hira</span><b>100</b></div>
                    <div className="lb-row" data-from="0"><Avatar name="Bilal Ahmed" size={28} /><span className="grow">Bilal</span><b>60</b></div>
                  </div>
                </div>
              </div>
              <div className="card stack">
                <div className="row lp-brandtext"><Sparkles size={16} /> AI Center</div>
                <div className="small muted">Trending categories (14 days)</div>
                {[['Web Development', 14, 100], ['Data & AI', 9, 64], ['Design', 6, 43]].map(([n, v, w]) => (
                  <div key={n}><div className="row between small"><span>{n}</span><b>{v}</b></div><div className="bar"><span className="ai-bar" style={{ width: `${w}%`, transformOrigin: 'left' }} /></div></div>
                ))}
                <p className="small ai-sug">3 requests have no helper yet. React questions are trending.</p>
              </div>
            </div>
          </Win>
          <Cap k={6} />
        </section>

        {/* 7 JOIN */}
        <section id="join" aria-label="Join" {...sp(7, 'lp-join')}>
          {!reduce && [0, 1, 2].map((i) => <div key={i} className="jn-ring" style={{ width: `${40 + i * 22}vmin`, height: `${40 + i * 22}vmin`, marginLeft: `-${20 + i * 11}vmin`, marginTop: `-${20 + i * 11}vmin` }} />)}
          <div className="lp-join-inner">
            <h2 className="jn-item">Someone out there can solve your problem today.</h2>
            <div className="lp-stats jn-item">
              {[['Members', stats.members], ['Requests posted', stats.requests], ['Solved', stats.solved], ['Active helpers', stats.helpers]].map(([l, v]) => (
                <div key={l}><div className="num jn-count" data-end={v}>{Number(v).toLocaleString()}</div><div className="label">{l}</div></div>
              ))}
            </div>
            <div className={`row jn-item jn-cta ${reduce ? 'on' : ''}`} style={{ justifyContent: 'center' }}>
              <Link to="/auth?mode=signup" className="btn primary lg">Post your first request <ArrowRight size={16} /></Link>
              <Link to="/auth?mode=signup" className="btn lg">Become a helper</Link>
            </div>
          </div>
        </section>
      </div>

      <motion.footer initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="lp-foot">
        © {new Date().getFullYear()} Helplytics AI · Get unstuck. Help others. Build trust.
      </motion.footer>
    </div>
  );
}
