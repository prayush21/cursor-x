// Cursor Scroll: runtime engine.
//
// LinkedIn's 2026 web app uses hashed atomic class names (e.g. "hcbjwg") and
// hashed CSS variables whose values are light-dark() pairs. Class names are
// useless as hooks, so this script:
//   1. switches the page to color-scheme: dark (LinkedIn has a full dark palette),
//   2. remaps LinkedIn's colour tokens to X's palette, matched by their
//      light/dark VALUES (stable) rather than their hashed NAMES (unstable),
//   3. tags structural elements with data-lx-* attributes (post cards, action
//      buttons, names...) using aria labels, icon ids and test ids, so the CSS
//      in x-theme.css can target them,
//   4. styles LinkedIn's legacy overlays (messaging, dialogs) that live inside
//      an open shadow root, which page CSS can't reach.
// Everything is undone by removing the "lx-on" class and the injected styles.
(() => {
  // The manifest has two entries (page, and the Messaging iframe); never run twice in one frame.
  if (window.__lxLoaded) return;
  window.__lxLoaded = true;
  const ROOT = document.documentElement;
  const ON = "lx-on";
  let enabled = true;
  let light = false; // X's light theme instead of dark ("mode" in storage)

  /* ---------------------------------------------------------------- tokens */
  const X = {
    bg: "#000000",
    raised: "#16181c",
    text: "#e7e9ea",
    text2: "#71767b",
    border: "#2f3336",
    borderStrong: "#536471",
    blue: "#1d9bf0",
    blueHover: "#1a8cd8",
    blueTint: "rgba(29,155,240,0.1)",
    blueTint2: "rgba(29,155,240,0.2)",
    hover: "rgba(231,233,234,0.1)",
    green: "#00ba7c",
    white: "#ffffff",
  };
  // X's light theme ("Default" display): same roles, light values.
  const X_LIGHT = {
    bg: "#ffffff",
    raised: "#f7f9f9",
    text: "#0f1419",
    text2: "#536471",
    border: "#eff3f4",
    borderStrong: "#cfd9de",
    blue: "#1d9bf0",
    blueHover: "#1a8cd8",
    blueTint: "rgba(29,155,240,0.1)",
    blueTint2: "rgba(29,155,240,0.2)",
    hover: "rgba(15,20,25,0.1)",
    green: "#00ba7c",
    white: "#ffffff",
  };
  // LinkedIn token value "light|dark"  ->  X colour role.
  const PAIRS = {
    "#fff|#1b1f23": "bg", // card surface
    "#f4f2ee|#000": "bg", // page canvas
    "#f4f2ee|#293037": "raised",
    "#000000e6|#ffffffe6": "text", // primary text
    "#1f1f1f|#e4e4e4": "text",
    "#000|#fff": "text",
    "#000000bf|#ffffffbf": "text2", // icons / strong secondary
    "#0009|#fff9": "text2", // secondary text
    "#666|#b2b2b2": "text2",
    "#666|#e4e4e4": "text2",
    "#8c8c8c33|#8c8c8c40": "border", // dividers, card borders
    "#8c8c8c4d|#8c8c8c59": "border",
    "#8c8c8c4d|#8c8c8c4d": "border",
    "#8c8c8c66|#8c8c8c73": "borderStrong",
    "#e4e4e4|#424242": "border",
    "#e4e4e4|#38434f": "border",
    "#f2f2f2|#424242": "border",
    "#e9e3dc|#38434f": "border",
    "#dde7f1|#38434f": "border",
    "#0000004d|#ffffff4d": "borderStrong", // outline-button borders
    "#00000073|#ffffff73": "borderStrong",
    "#8c8c8c1a|#8c8c8c26": "hover", // hover fills
    "#0a66c2|#71b7fb": "blue", // brand / links / primary buttons
    "#0a66c2|#aad6ff": "blue",
    "#0a66c2|#fff": "blue",
    "#004182|#aad6ff": "blueHover",
    "#378fe91a|#378fe926": "blueTint",
    "#378fe933|#378fe940": "blueTint2",
    "#fff|#000000e6": "white", // text on primary buttons
    "#cb112d|#fd93a3": "blue", // notification badges (X uses blue)
    "#01754f|#37c898": "blue", // selected filter chips, "Open to" (X has no green UI)
    "#fafafa|#2f2f2f": "raised",
    "#edf3f8|#293037": "raised",
    "#f8fafd|#293037": "raised",
    "#f6fbff|#293037": "raised",
  };

  const norm = (s) => s.replace(/\s+/g, "").toLowerCase();
  const tokenStyle = document.createElement("style");
  tokenStyle.id = "lx-tokens";

  function buildTokens() {
    if (!document.body) return false;
    // Our own overrides hide LinkedIn's light-dark() values, so read with them off.
    const prev = tokenStyle.textContent;
    if (prev) tokenStyle.textContent = "";
    const cs = getComputedStyle(document.body);
    const out = [];
    for (let i = 0; i < cs.length; i++) {
      const name = cs[i];
      if (!name.startsWith("--")) continue;
      const m = /^light-dark\((.+),(.+)\)$/.exec(cs.getPropertyValue(name).trim());
      if (!m) continue;
      const hit = PAIRS[norm(m[1]) + "|" + norm(m[2])];
      if (hit) out.push(`${name}:${(light ? X_LIGHT : X)[hit]}!important;`);
    }
    if (!out.length) { tokenStyle.textContent = prev; return false; }
    tokenStyle.textContent = `html.${ON} body{${out.join("")}}`;
    return true;
  }

  /* --------------------------------------------------------------- tagging */
  const ICON_ACT = [
    ["thumbs-up", "like"],
    ["comment", "reply"],
    ["arrows-swap", "repost"],
    ["paper-plane", "send"],
  ];
  const ACT_LABEL = /^(Like|Comment|Repost|Send|Celebrate|Support|Love|Insightful|Funny)$/i;

  function tagActions(scope) {
    scope.querySelectorAll("button svg[id], a svg[id]").forEach((svg) => {
      const act = ICON_ACT.find(([p]) => svg.id.startsWith(p));
      if (!act) return;
      const btn = svg.closest("button, a");
      if (!btn || btn.dataset.lxAct) return;
      const label = (btn.innerText || "").trim();
      const aria = btn.getAttribute("aria-label") || "";
      if (!ACT_LABEL.test(label) && !aria.startsWith("Reaction button")) return;
      btn.dataset.lxAct = act[1];
      let row = btn.parentElement;
      while (row && row !== document.body && !row.matches("[role='listitem']") &&
             row.querySelectorAll("svg[id^='comment'],svg[id^='paper-plane'],svg[id^='arrows-swap']").length < 2) {
        row = row.parentElement;
      }
      // A comment's Like has no Repost/Send next to it: climbing would reach the whole post, so skip.
      if (row && row !== document.body && !row.matches("[role='listitem']") &&
          !row.querySelector('[data-testid="expandable-text-box"], figure, video, p')) row.dataset.lxBar = "1";
    });
  }

  // Posts: tag the post and its parts (header, text, media, counts) by what
  // they contain, not by nesting depth, because nesting differs between post
  // types (plain, reshare, ad, video...).
  function partRoot(anchor, post, others) {
    let r = anchor;
    while (r.parentElement && r.parentElement !== post &&
           !others.some((o) => o && o !== anchor && !anchor.contains(o) && r.parentElement.contains(o))) {
      r = r.parentElement;
    }
    // display:contents wrappers have no box, so step down to the real box.
    while (r !== anchor && r.childElementCount === 1 && getComputedStyle(r).display === "contents") {
      r = r.firstElementChild;
    }
    return r;
  }

  const CARD_SEL = '[data-testid="mainFeed"] [role="listitem"]';
  // PERF: only the cards that changed are re-tagged, not the whole feed.
  function cardsFor(roots) {
    if (!roots) return document.querySelectorAll(CARD_SEL);
    const set = new Set();
    for (const r of roots) {
      const c = r.closest(CARD_SEL);
      if (c) set.add(c);
      r.querySelectorAll(CARD_SEL).forEach((x) => set.add(x));
    }
    return set;
  }
  function tagPosts(cards) {
    cards.forEach((card) => {
      if (card.querySelector('[aria-label="Start a post"]')) { card.dataset.lxComposer = "1"; return; }
      if (!card.querySelector("a[href*='/in/'],a[href*='/company/']")) return; // sort bar etc.
      card.dataset.lxPost = "1";
      let name = card.querySelector("[data-lx-name]");
      if (!name) {
        for (const p of card.querySelectorAll("p")) {
          if (parseInt(getComputedStyle(p).fontWeight, 10) >= 600) { p.dataset.lxName = "1"; name = p; break; }
        }
      }
      const text = card.querySelector('[data-testid="expandable-text-box"]');
      const media = [...card.querySelectorAll("figure, video, [data-vjs-player], li[data-page-card], article")]
        .find((m) => m.offsetWidth >= 200 && !(name && m.contains(name))) ||
        // link preview cards ("ultralytics.com", job links) are a wide <a> under the text, no figure
        [...card.querySelectorAll("a[href]")].find((a) => a.offsetWidth >= 400 && a.offsetHeight >= 40 &&
          !(name && a.contains(name)) && !(text && text.contains(a)) && !a.closest('[data-testid*="commentList"]') &&
          !a.querySelector("[data-lx-act], [data-lx-bar]") &&
          a.getBoundingClientRect().top >= (text || name || card).getBoundingClientRect().bottom - 1);
      const bar = card.querySelector("[data-lx-bar]");
      const counts = card.querySelector("svg[id*='consumption']");
      const anchors = [name, text, media, bar, counts];
      const tag = (el, kind) => {
        if (!el) return;
        const root = partRoot(el, card, anchors);
        if (!root.dataset.lxPart) root.dataset.lxPart = kind;
      };
      tag(name, "header");
      tag(text, "text");
      tag(media, "media");
      tag(counts, "counts");
      tagSlots(card);
      tagSocial(card);
      tagComments(card);
      tagActor(card, name);
      tagStats(card);
      ensureBookmark(card);
    });
  }

  // PERF: attributes that replace :has() rules in x-theme.css.
  function tagSlots(card) {
    const bar = card.querySelector("[data-lx-bar]");
    if (bar) bar.querySelectorAll("[data-lx-act]").forEach((btn) => {
      let k = btn;
      while (k.parentElement && k.parentElement !== bar) k = k.parentElement;
      if (k.parentElement === bar && k.dataset.lxSlot !== btn.dataset.lxAct) k.dataset.lxSlot = btn.dataset.lxAct;
    });
    const header = card.querySelector('[data-lx-part="header"]');
    if (!header) return;
    const first = header.firstElementChild;
    const fig = first && first.querySelector("figure");
    if (fig && !first.dataset.lxAvatar) {
      first.dataset.lxAvatar = "1";
      for (let e = fig.parentElement; e && e !== first; e = e.parentElement) e.dataset.lxAvatarBox = "1";
    }
    const actor = header.querySelector("[data-lx-actor]");
    if (actor) {
      let k = actor;
      while (k.parentElement && k.parentElement !== header) k = k.parentElement;
      if (k.parentElement === header) k.dataset.lxActorBox = "1";
    }
  }
  const COMPOSE_SVG = 'main svg[id^="video-outline-medium"], main svg[id^="image-outline-medium"], main svg[id^="align-left-outline-medium"]';
  function tagComposer() {
    document.querySelectorAll(COMPOSE_SVG).forEach((svg) => {
      const b = svg.closest('button, [role="button"], a');
      if (!b || b.dataset.lxComposeBtn) return;
      b.dataset.lxComposeBtn = "1";
      const row = b.parentElement;
      if (row && row.querySelector(':scope > [role="button"] svg[id^="video-outline-medium"]') &&
          row.querySelector(':scope > [role="button"] svg[id^="image-outline-medium"]')) row.dataset.lxComposeRow = "1";
    });
  }

  // ---- X-style post details -------------------------------------------------

  // "Param Shah likes this" / "... reposted this" line: X shows only a small
  // icon and a bold gray line, no avatar.
  const SOCIAL_RE = /\b(likes?|loves?|celebrates?|supports?|finds? this|reacted|commented|replied|reposted|follows?|followed by|is hiring|shared|suggested)\b/i;
  // Comments under a post, laid out like X replies. Each comment is a row of
  // [avatar column][body]; the body is [head row][text][action row]. LinkedIn's
  // hashed classes change, so the parts are found by what they contain.
  const COMMENT_TIME = /^\s*\d+\s*(s|m|h|d|w|mo|yr|y)\s*$/;
  function tagComments(card) {
    tagReplyBox(card);
    card.querySelectorAll("button:not([data-lx-c-more]), [role=button]:not([data-lx-c-more])").forEach((b) => {
      const bt = (b.textContent || "").trim();
      if (/^(See|Load) (\d+ )?(more|previous) (comments|replies)/i.test(bt)) b.dataset.lxCMore = "1";
      else if (/^Most (relevant|recent)$/i.test(bt)) b.dataset.lxCSort = "1";
    });
    card.querySelectorAll("[data-lx-c-sort], [data-lx-c-more]").forEach((el) => tagRegion(card, el));
    const list = card.querySelector('[data-testid*="commentList"]');
    if (!list) return;
    tagRegion(card, list);
    list.dataset.lxComments = "1";
    if (!card._lxThreadObs && threadObserver()) { card._lxThreadObs = true; threadObserver().observe(card); }
    list.querySelectorAll("a > figure").forEach((fig) => {
      let col = fig.parentElement;
      while (col.parentElement && col.parentElement !== list && col.parentElement.children.length < 2) col = col.parentElement;
      const row = col.parentElement;
      if (!row || row === list || row.dataset.lxComment) return;
      const body = col.nextElementSibling;
      if (!body || !body.querySelector('button[aria-label="Reply"]')) return; // the reply box has an avatar too
      row.dataset.lxComment = "1";
      col.dataset.lxCAvatar = "1";
      body.dataset.lxCBody = "1";
      // head row: the parent of the author link (sometimes one wrapper below the body)
      const link = [...body.querySelectorAll("a")].find((a) => a.firstElementChild && a.firstElementChild.children.length >= 2 && a.querySelector("p"));
      const head = link && link.parentElement;
      let top = head;
      while (top && top.parentElement !== body) top = top.parentElement;
      const rest = [...body.children].filter((c) => c !== top);
      if (head) {
        head.dataset.lxCHead = "1";
        const inner = link.firstElementChild;
        link.dataset.lxCLink = "1";
        inner.dataset.lxCLink = "1";
        inner.children[0].dataset.lxCName = "1";
        inner.children[1].dataset.lxCSub = "1";
        const degree = [...inner.children[0].querySelectorAll("span")].find((sp) => /^•/.test((sp.textContent || "").trim()));
        if (degree) degree.dataset.lxCDegree = "1";
        for (const el of head.children) {
          if (el !== link && COMMENT_TIME.test(el.textContent || "")) el.dataset.lxCTime = "1";
        }
      }
      // the body's children are often display:contents wrappers: tag the real box
      const box = (el) => {
        while (el.childElementCount === 1 && getComputedStyle(el).display === "contents") el = el.firstElementChild;
        return el;
      };
      if (top && top !== head) box(top).dataset.lxCHeadWrap = "1";
      for (const el of rest) {
        if (el.querySelector("a > figure")) continue; // nested replies
        if (el.querySelector('button[aria-label="Reply"]')) box(el).dataset.lxCBar = "1";
        else if (el.querySelector('[data-testid="expandable-text-box"], p')) box(el).dataset.lxCText = "1";
      }
      // Follow sits in a display:contents wrapper inside the head row
      const follow = head && head.querySelector('[aria-label^="Follow "]');
      if (follow) follow.dataset.lxCFollow = "1";
    });
  }

  // The "Add a comment" box under a post: X's reply box (40px avatar, 20px text, no frame).
  // The comments area: the block beside the action bar that holds the sort menu,
  // the comment box, the list and "See more comments" (often a direct child of the post).
  function tagRegion(card, from) {
    let region = from;
    while (region.parentElement && region.parentElement !== card && !region.parentElement.querySelector("[data-lx-bar]")) region = region.parentElement;
    if (region !== card && !region.querySelector("[data-lx-bar]") && !region.dataset.lxCRegion) region.dataset.lxCRegion = "1";
  }

  function tagReplyBox(card) {
    card.querySelectorAll('[data-testid^="ui-core-tiptap-text-editor"], [contenteditable="true"]').forEach((ed) => {
      const done = ed.closest("[data-lx-compose]");
      if (done) {
        done.querySelectorAll("button:not([data-lx-c-submit])").forEach((b) => {
          if (/^(Comment|Reply|Post)$/i.test((b.textContent || "").trim())) b.dataset.lxCSubmit = "1";
        });
        return;
      }
      let row = ed.parentElement;
      while (row && row !== card && !row.querySelector("figure")) row = row.parentElement;
      if (!row || row === card) return;
      row.dataset.lxCompose = "1";
      row.querySelectorAll("button").forEach((b) => {
        if (/^(Comment|Reply|Post)$/i.test((b.textContent || "").trim())) b.dataset.lxCSubmit = "1";
      });
      // the whole comments area = the compose row's ancestor that sits beside the action bar
      let region = row;
      tagRegion(card, region);
      for (let n = ed.parentElement; n && n !== row; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) > 8) { n.dataset.lxComposeBox = "1"; break; }
      }
    });
  }

  function tagSocial(card) {
    if (card.querySelector("[data-lx-social]")) return;
    const actorLink = card.querySelector("[data-lx-name]");
    for (const p of card.querySelectorAll("p")) {
      if (actorLink && (p === actorLink || (p.compareDocumentPosition(actorLink) & Node.DOCUMENT_POSITION_PRECEDING))) break;
      const t = (p.textContent || "").trim();
      if (!t || t.length > 140 || !SOCIAL_RE.test(t)) continue;
      // the row = nearest ancestor that also holds the avatar figure
      let row = p.parentElement;
      while (row && row !== card && !row.querySelector("figure")) row = row.parentElement;
      if (!row || row === card) return;
      row.dataset.lxSocial = /repost|shared/i.test(t) ? "repost" : /comment|repl/i.test(t) ? "reply" : /follow|hiring/i.test(t) ? "person" : "like";
      p.dataset.lxSocialText = "1";
      return;
    }
  }

  // Author block: X puts "Name · degree · time" on one line. LinkedIn's actor
  // column holds name, headline and time as separate rows; tag them so CSS
  // can put the time on the name line and the headline under it.
  const TIME_RE = /^\s*(\d+\s*(s|m|h|d|w|mo|yr|y)\b|Promoted|Sponsored)/i;
  // X shows only "5d" or "15h · Edited": drop LinkedIn's visibility icon and its bullet.
  // The original text stays in the page; CSS shows this label in its place.
  function tagTime(card) {
    // X labels sponsored posts "Ad"
    const promo = [...card.querySelectorAll("[data-lx-actor-time] p")].find((q) => /^\s*(Promoted|Sponsored)\b/i.test(q.textContent || ""));
    if (promo) { if (promo.dataset.lxTime !== "Ad") promo.dataset.lxTime = "Ad"; return; }
    const p = card.querySelector('[data-lx-actor-time] p:has(svg[aria-label^="Visibility"], svg[id^="earth-"])');
    if (!p) return;
    const label = (p.textContent || "").replace(/\s*[•·]\s*/g, " · ").replace(/[\s·]+$/, "").trim();
    if (label && p.dataset.lxTime !== label) p.dataset.lxTime = label;
  }

  function tagActor(card, name) {
    if (card.querySelector("[data-lx-actor]")) { tagTime(card); return; }
    if (!name) return;
    const timeP = [...card.querySelectorAll("p")].find((p) => !name.contains(p) && p !== name &&
      (name.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) && TIME_RE.test(p.textContent || ""));
    if (!timeP) return;
    let col = name.parentElement;
    while (col && col !== card && !col.contains(timeP)) col = col.parentElement;
    if (!col || col === card) return;
    const kidOf = (el) => { let k = el; while (k && k.parentElement !== col) k = k.parentElement; return k; };
    const nameWrap = kidOf(name), timeWrap = kidOf(timeP);
    if (!nameWrap || !timeWrap || nameWrap === timeWrap) return;
    col.dataset.lxActor = "1";
    if (col.parentElement) col.parentElement.dataset.lxActorWrap = "1";
    nameWrap.dataset.lxActorName = "1";
    timeWrap.dataset.lxActorTime = "1";
    for (const k of col.children) {
      if (k === nameWrap || k === timeWrap) continue;
      if ((k.textContent || "").trim()) { k.dataset.lxActorSub = "1"; break; }
    }
    tagTime(card);
  }

  // Counts: LinkedIn's "288 reactions · 59 comments · 15 reposts" row is
  // folded into the action bar, next to X's icons, like X shows them.
  const parseNum = (s) => {
    const m = /([\d.,]+)\s*([KM])?/i.exec(s || "");
    if (!m) return 0;
    let n = parseFloat(m[1].replace(/,/g, ""));
    if (m[2]) n *= m[2].toUpperCase() === "K" ? 1e3 : 1e6;
    return Math.round(n);
  };
  const fmtNum = (n) => {
    if (!n) return "";
    if (n >= 1e6) return (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, "") + "M";
    if (n >= 1e4) return Math.round(n / 1e3) + "K";
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(n);
  };
  // text nodes joined with spaces: LinkedIn puts "295" (aria-hidden) right
  // before "18 comments", and textContent would glue them into "29518".
  const textOf = (el) => {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) out.push(n.nodeValue);
    return out.join(" ").replace(/\s+/g, " ");
  };
  function readCounts(card) {
    const row = card.querySelector('[data-lx-part="counts"]');
    const t = row ? textOf(row) : "";
    let likes = 0;
    let m;
    if ((m = /([\d.,]+[KM]?)\s+reactions?(?![a-z])/i.exec(t))) likes = parseNum(m[1]);
    else if ((m = /\band\s+([\d.,]+[KM]?)\s+others?(?![a-z])/i.exec(t))) likes = parseNum(m[1]) + 1;
    else if (/\S+\s+and\s+\S+.*?reacted/i.test(t)) likes = 2;
    else if (/reacted/i.test(t)) likes = 1;
    const c = /([\d.,]+[KM]?)\s+comments?(?![a-z])/i.exec(t);
    const r = /([\d.,]+[KM]?)\s+reposts?(?![a-z])/i.exec(t);
    return { like: likes, reply: c ? parseNum(c[1]) : 0, repost: r ? parseNum(r[1]) : 0 };
  }
  function tagStats(card) {
    const bar = card.querySelector("[data-lx-bar]");
    if (!bar) return;
    const counts = readCounts(card);
    bar.querySelectorAll("[data-lx-act]").forEach((btn) => {
      const v = fmtNum(counts[btn.dataset.lxAct] || 0);
      if (v) { if (btn.dataset.lxCount !== v) btn.dataset.lxCount = v; }
      else if (btn.dataset.lxCount) delete btn.dataset.lxCount;
    });
    if (card.querySelector('[data-lx-part="counts"]')) card.dataset.lxStats = "1";
  }

  // Bookmark: X keeps it in the action bar. LinkedIn's Save lives in the
  // post's "..." menu, so the button opens that menu out of sight and clicks
  // its Save / Unsave item.
  function ensureBookmark(card) {
    const bar = card.querySelector("[data-lx-bar]");
    if (!hydrated || !bar || bar.querySelector(".lx-bookmark")) return;
    if (!card.querySelector('button[aria-label^="Open control menu"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lx-bookmark";
    b.dataset.lxKeep = "1";
    b.dataset.lxSaved = "0";
    b.setAttribute("aria-label", "Save post");
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = '<span class="lx-bookmark-icon"></span>';
    b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); toggleSave(card, b); });
    bar.appendChild(b);
  }
  const findSaveItem = () => {
    // Only the post's own "..." menu: an item that reads exactly Save / Unsave
    // (the sidebar's "Saved items" link must never match).
    for (const m of document.querySelectorAll('[role="menu"]')) {
      if (m.closest("aside, nav, header")) continue;
      const it = [...m.querySelectorAll('[role="menuitem"]')].find((i) => i.tagName !== "A" &&
        /^(Save|Unsave)$/i.test((i.textContent || "").trim()));
      if (it) return it;
    }
    return null;
  };
  const wait = (fn, ms) => new Promise((res) => {
    const t0 = Date.now();
    (function tick() { const v = fn(); if (v || Date.now() - t0 > ms) res(v); else setTimeout(tick, 50); })();
  });
  let saving = false;
  async function toggleSave(card, b) {
    if (saving) return;
    const ctl = card.querySelector('button[aria-label^="Open control menu"]');
    if (!ctl) return;
    saving = true;
    ROOT.classList.add("lx-silent");
    try {
      ctl.click();
      // the first menu open of a session can take a few seconds to load
      const item = await wait(findSaveItem, 6000);
      if (item) {
        const wasSaved = /^Unsave/i.test((item.textContent || "").trim()) || !!item.querySelector('svg[id^="bookmark-fill"]');
        item.click();
        b.dataset.lxSaved = wasSaved ? "0" : "1";
        b.setAttribute("aria-pressed", wasSaved ? "false" : "true");
        b.setAttribute("aria-label", wasSaved ? "Save post" : "Unsave post");
      } else if (ctl.getAttribute("aria-expanded") === "true") {
        ctl.click();
      }
    } finally {
      setTimeout(() => { ROOT.classList.remove("lx-silent"); saving = false; }, 250);
    }
  }
  // When the user opens a post's "..." menu themselves, read its Save state
  // so the bookmark icon shows the truth.
  function syncSavedFromMenu() {
    const item = findSaveItem();
    if (!item) return;
    const open = document.querySelector('button[aria-label^="Open control menu"][aria-expanded="true"]');
    const card = open && open.closest("[data-lx-post]");
    const b = card && card.querySelector(".lx-bookmark");
    if (!b || saving) return;
    const saved = /^Unsave/i.test((item.textContent || "").trim()) || !!item.querySelector('svg[id^="bookmark-fill"]');
    b.dataset.lxSaved = saved ? "1" : "0";
    b.setAttribute("aria-pressed", saved ? "true" : "false");
  }

  // PERF: pure read. Writes happen afterwards in one pass, so tagging one
  // card no longer forces a fresh layout before the next card is measured.
  function isCard(el) {
    if (el.dataset.lxCard || el.dataset.lxInner) return false;
    if (el.offsetWidth < 200 || el.offsetHeight < 48) return false; // not laid out yet: retry later
    const cs = getComputedStyle(el);
    if (!(parseFloat(cs.borderTopLeftRadius) >= 6)) return false;
    if (cs.borderTopWidth === "0px" && cs.backgroundColor === "rgba(0, 0, 0, 0)" && cs.boxShadow === "none") return false;
    return !el.closest("button,a,figure,[role=dialog]");
  }

  function tagCards(scope) {
    // Generic card detection for every page: rounded boxes that are filled,
    // bordered or shadowed become flat X sections (centre) or X panels (side).
    // Lazy-loaded content is re-checked as it renders, including the
    // ancestors of whatever was just added.
    const SEL = "main section, main div, main li, aside section, aside div";
    const list = scope.querySelectorAll ? [...scope.querySelectorAll(SEL)] : [];
    for (let e = scope.nodeType === 1 ? scope : null; e && e.tagName !== "MAIN" && e !== document.body; e = e.parentElement) {
      if (e.matches?.(SEL)) list.unshift(e);
    }
    const hits = list.filter(isCard);
    const hitSet = new Set(hits);
    // document order: an outer card is tagged before the cards inside it
    for (const el of hits) {
      let outer = el.parentElement?.closest("[data-lx-card]");
      if (!outer) for (let p = el.parentElement; p; p = p.parentElement) if (hitSet.has(p)) { outer = p; break; }
      if (outer) el.dataset.lxInner = "1";
      else el.dataset.lxCard = el.closest("aside") ? "side" : "main";
    }
  }

  const btnSeen = new WeakSet();
  let swept = new WeakSet();
  function tagButtons(scope) {
    // Classify pill buttons by how LinkedIn painted them. The visible pill is
    // often the button's first <span>, so test the element and that child.
    // After the token remap LinkedIn blue is X blue: rgb(29, 155, 240).
    const BLUE = "rgb(29, 155, 240)";
    const out = [];
    scope.querySelectorAll("button:not([data-lx-act]), a:not([data-lx-act])").forEach((b) => {
      if (btnSeen.has(b) || b.closest('[data-testid="primary-nav"],[data-lx-bar]')) return;
      // innerText forces layout; textContent is a cheap pre-filter
      if (!(b.textContent || "").trim()) { btnSeen.add(b); return; }
      btnSeen.add(b);
      if (b.offsetHeight < 24 || b.offsetHeight > 60 || !(b.innerText || "").trim()) return;
      for (const el of [b, b.firstElementChild]) {
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (!(parseFloat(cs.borderTopLeftRadius) >= 12)) continue;
        if (cs.backgroundColor === BLUE) { out.push([el, "primary"]); return; }
        const outlined = (cs.borderTopWidth !== "0px" && cs.borderTopStyle !== "none") || /inset/.test(cs.boxShadow);
        if (outlined) { out.push([el, "secondary"]); return; }
      }
    });
    for (const [el, k] of out) el.dataset.lxBtn = k;
  }

  // Safety net for surfaces LinkedIn paints with hard-coded colours instead of
  // tokens (common on the older pages): light backgrounds go black and dark
  // text goes light. Media, buttons we styled and anything inside them is skipped.
  const lum = (c) => {
    const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(c);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : +m[4];
    return { l: (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255, a };
  };
  function sweep(scope) {
    if (light) return; // LinkedIn's own light palette already matches; the net is for dark mode only
    const root = scope.nodeType === 1 ? scope : document.body;
    if (!root) return;
    const els = [root, ...root.querySelectorAll("div,section,ul,li,article,header,footer,aside,nav,span,p,h1,h2,h3,h4,a,form,main")];
    const lightEls = [], darkEls = [];
    for (const el of els) {
      if (swept.has(el)) continue;
      swept.add(el);
      if (el.closest("figure,video,iframe,svg,[data-lx-btn],[data-lx-keep],img")) continue;
      const cs = getComputedStyle(el);
      const bg = lum(cs.backgroundColor);
      if (bg && bg.a > 0.5 && bg.l > 0.8 && el.offsetWidth > 24 && el.offsetHeight > 16 && !cs.backgroundImage.includes("url(")) lightEls.push(el);
      const fg = lum(cs.color);
      if (fg && fg.a > 0.5 && fg.l < 0.25) darkEls.push(el);
    }
    for (const el of lightEls) el.dataset.lxLight = "1";
    for (const el of darkEls) el.dataset.lxDark = "1";
  }

  // Feed tabs ("For you" / "Network"): role=button whose label reads "X, 1 of 2[, selected]".
  function tagTabs() {
    document.querySelectorAll('[aria-label="Primary content"] [role="button"][aria-labelledby]').forEach((b) => {
      const lab = document.getElementById(b.getAttribute("aria-labelledby"));
      const t = lab ? lab.textContent : "";
      if (!/, \d+ of \d+/.test(t)) return;
      b.dataset.lxTab = /selected/.test(t) ? "on" : "off";
      const up = (e) => { e = e && e.parentElement; while (e && getComputedStyle(e).display === "contents") e = e.parentElement; return e; };
      const row = up(b), bar = up(row);
      if (row) row.dataset.lxTabs = "1";
      if (bar && bar.getAttribute("aria-label") !== "Primary content") bar.dataset.lxTabsbar = "1";
    });
  }

  // Filter-chip rows (Notifications: All / Jobs / My posts / Mentions) become X tab bars.
  function tagChips() {
    document.querySelectorAll("main input[type='checkbox'] + label").forEach((lab) => {
      const chip = lab.parentElement && lab.parentElement.parentElement;
      const row = chip && chip.parentElement;
      if (!row || row.dataset.lxChips || (lab.textContent || "").trim().length > 24) return;
      const kids = [...row.children];
      const ok = kids.length >= 2 && kids.length <= 6 &&
        kids.every((k) => k.querySelector(":scope > div > input[type='checkbox'] + label"));
      if (!ok) return;
      row.dataset.lxChips = "1";
      kids.forEach((k) => { k.dataset.lxChip = "1"; });
      // Single-child wrappers above the row hold LinkedIn's padding and clipping.
      let w = row.parentElement;
      for (let i = 0; i < 2 && w && w.childElementCount === 1 && !w.matches("main, section, [aria-label]"); i++) {
        w.dataset.lxChipsWrap = "1";
        w = w.parentElement;
      }
    });
  }

  // ---- Left rail extras ------------------------------------------------------
  // X's rail lists more destinations than LinkedIn's top bar. Shortcuts that LinkedIn
  // keeps in the right column (Saved items, Games, Groups, Newsletters, Events) become
  // rail items with X icons, and For Business / Learning move into an X-style "More" menu.
  // Each item is a copy of LinkedIn's own Network item, so it keeps the rail's styling.
  const X_PATH = {
    saved: "M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z",
    games: "M7 6h10a5 5 0 0 1 5 5v2a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-2a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v2a3 3 0 0 0 5.6 1.5l.3-.5h4.2l.3.5A3 3 0 0 0 20 13v-2a3 3 0 0 0-3-3H7zm0 2h2v1.5h1.5v2H9V15H7v-1.5H5.5v-2H7V10zm9 .25a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zm2.25 2.25a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5z",
    groups: "M7.501 19.917L7.471 21H.472l.029-1.027c.184-6.618 3.736-8.977 7-8.977.963 0 1.95.212 2.87.672-.444.478-.851 1.03-1.212 1.656-.507-.204-1.054-.329-1.658-.329-2.767 0-4.57 2.223-4.938 6.004H7.56c-.023.302-.05.599-.059.917zm15.998.056L23.528 21H9.472l.029-1.027c.184-6.618 3.736-8.977 7-8.977s6.816 2.358 7 8.977zM21.437 19c-.367-3.781-2.17-6.004-4.938-6.004s-4.57 2.223-4.938 6.004h9.875zm-4.938-9c-.799 0-1.527-.279-2.116-.73-.836-.64-1.384-1.638-1.384-2.77 0-1.93 1.567-3.5 3.5-3.5s3.5 1.57 3.5 3.5c0 1.132-.548 2.13-1.384 2.77-.589.451-1.317.73-2.116.73zm-1.5-3.5c0 .827.673 1.5 1.5 1.5s1.5-.673 1.5-1.5-.673-1.5-1.5-1.5-1.5.673-1.5 1.5zM7.5 3C9.433 3 11 4.57 11 6.5S9.433 10 7.5 10 4 8.43 4 6.5 5.567 3 7.5 3zm0 2C6.673 5 6 5.673 6 6.5S6.673 8 7.5 8 9 7.327 9 6.5 8.327 5 7.5 5z",
    newsletters: "M3 4.5C3 3.12 4.12 2 5.5 2h13C19.88 2 21 3.12 21 4.5v15c0 1.38-1.12 2.5-2.5 2.5h-13C4.12 22 3 20.88 3 19.5v-15zM5.5 4c-.28 0-.5.22-.5.5v15c0 .28.22.5.5.5h13c.28 0 .5-.22.5-.5v-15c0-.28-.22-.5-.5-.5h-13zM16 10H8V8h8v2zm-8 2h8v2H8v-2z",
    events: "M6 3V2h2v1h6V2h2v1h1.5C18.88 3 20 4.119 20 5.5v2h-2v-2c0-.276-.22-.5-.5-.5H16v1h-2V5H8v1H6V5H4.5c-.28 0-.5.224-.5.5v12c0 .276.22.5.5.5h3v2h-3C3.12 20 2 18.881 2 17.5v-12C2 4.119 3.12 3 4.5 3H6zm9.5 8c-2.49 0-4.5 2.015-4.5 4.5s2.01 4.5 4.5 4.5 4.5-2.015 4.5-4.5-2.01-4.5-4.5-4.5zM9 15.5C9 11.91 11.91 9 15.5 9s6.5 2.91 6.5 6.5-2.91 6.5-6.5 6.5S9 19.09 9 15.5zm5.5-2.5h2v2.086l1.71 1.707-1.42 1.414-2.29-2.293V13z",
    more: "M3.75 12c0-4.56 3.69-8.25 8.25-8.25s8.25 3.69 8.25 8.25-3.69 8.25-8.25 8.25S3.75 16.56 3.75 12zM12 1.75C6.34 1.75 1.75 6.34 1.75 12S6.34 22.25 12 22.25 22.25 17.66 22.25 12 17.66 1.75 12 1.75zm-4.75 11.5c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25S6 11.31 6 12s.56 1.25 1.25 1.25zm9.5 0c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25-1.25.56-1.25 1.25.56 1.25 1.25 1.25zM13.25 12c0 .69-.56 1.25-1.25 1.25s-1.25-.56-1.25-1.25.56-1.25 1.25-1.25 1.25.56 1.25 1.25z",
    business: "M7.323 2h11.443l-3 5h6.648L6.586 22.83 7.847 14H2.523l4.8-12zm1.354 2l-3.2 8h4.676l-.739 5.17L17.586 9h-5.352l3-5H8.677z",
    learning: "M3 4.5C3 3.12 4.12 2 5.5 2h13C19.88 2 21 3.12 21 4.5v15c0 1.38-1.12 2.5-2.5 2.5h-13C4.12 22 3 20.88 3 19.5v-15zM5.5 4c-.28 0-.5.22-.5.5v15c0 .28.22.5.5.5h13c.28 0 .5-.22.5-.5v-15c0-.28-.22-.5-.5-.5h-13zM10 8.5l5.5 3.5-5.5 3.5v-7z",
    settings: "M10.54 1.75h2.92l1.57 2.36c.11.17.32.25.53.21l2.53-.59 2.17 2.17-.58 2.54c-.05.2.04.41.21.53l2.36 1.57v2.92l-2.36 1.57c-.17.12-.26.33-.21.53l.58 2.54-2.17 2.17-2.53-.59c-.21-.04-.42.04-.53.21l-1.57 2.36h-2.92l-1.58-2.36c-.11-.17-.32-.25-.52-.21l-2.54.59-2.17-2.17.58-2.54c.05-.2-.03-.41-.21-.53l-2.35-1.57v-2.92L4.1 8.97c.18-.12.26-.33.21-.53L3.73 5.9 5.9 3.73l2.54.59c.2.04.41-.04.52-.21l1.58-2.36zm1.07 2l-.98 1.47C10.05 6.08 9 6.5 7.99 6.27l-1.46-.34-.6.6.33 1.46c.24 1.01-.18 2.07-1.05 2.64l-1.46.98v.78l1.46.98c.87.57 1.29 1.63 1.05 2.64l-.33 1.46.6.6 1.46-.34c1.01-.23 2.06.19 2.64 1.05l.98 1.47h.78l.97-1.47c.58-.86 1.63-1.28 2.65-1.05l1.45.34.61-.6-.34-1.46c-.23-1.01.18-2.07 1.05-2.64l1.47-.98v-.78l-1.47-.98c-.87-.57-1.28-1.63-1.05-2.64l.34-1.46-.61-.6-1.45.34c-1.02.23-2.07-.19-2.65-1.05l-.97-1.47h-.78zM12 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5c.82 0 1.5-.67 1.5-1.5s-.68-1.5-1.5-1.5zM8.5 12c0-1.93 1.56-3.5 3.5-3.5 1.93 0 3.5 1.57 3.5 3.5s-1.57 3.5-3.5 3.5c-1.94 0-3.5-1.57-3.5-3.5z",
  };
  const NAV_EXTRAS = [
    ["saved", "Saved items", "/my-items/saved-posts/", /^\/my-items/],
    ["games", "Games", "/games/", /^\/games/],
    ["groups", "Groups", "/groups/", /^\/groups/],
    ["newsletters", "Newsletters", "/mynetwork/network-manager/newsletters/", /newsletters/],
    ["events", "Events", "/events/", /^\/events/],
  ];
  const xIcon = (key, size) =>
    `<svg class="lx-nav-icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="currentColor" fill-rule="evenodd"><path d="${X_PATH[key]}"/></svg>`;

  // The clone's model item can carry a count badge (e.g. Network "1"): its leaf span holds a
  // number and sits before the label. Keep the label span, drop badge leaves.
  function setNavLabel(root, label) {
    const texts = [...root.querySelectorAll("span")].filter((s) => s.childElementCount === 0 && (s.textContent || "").trim());
    const isCount = (s) => /^\d+\+?$/.test(s.textContent.trim());
    const keep = texts.filter((s) => !isCount(s)).pop() || texts.pop();
    texts.forEach((s) => { if (s === keep) s.textContent = label; else if (isCount(s)) s.remove(); else s.textContent = ""; });
  }

  // Drop the model's count badge from a clone. On older pages the badge wrapper also holds
  // the icon, so only remove badge nodes that do not contain it. Clones must not repeat ids.
  function dropBadges(li, a) {
    li.querySelectorAll('[class*="badge" i], [aria-label*="notification" i]').forEach((n) => n !== a && !n.querySelector("svg") && n.remove());
    li.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  }

  function ensureNavExtras() {
    // new app: [data-testid=primary-nav]; older pages (Saved items, Games...): #global-nav
    const nav = document.querySelector('[data-testid="primary-nav"]') || document.querySelector("#global-nav");
    if (!nav) return;
    const notifA = nav.querySelector('li a[href*="/notifications"]');
    const ul = notifA && notifA.closest("ul");
    if (!ul) return;
    const lis = [...ul.children].filter((li) => li.tagName === "LI" && !li.dataset.lxNavExtra);
    const byHref = (frag) => lis.find((li) => (li.querySelector("a")?.getAttribute("href") || "").includes(frag));
    const notif = byHref("/notifications");
    const model = byHref("/mynetwork") || byHref("/jobs");
    // For Business and Learning live in a second list in the same nav
    const allLis = [...nav.querySelectorAll("li")].filter((li) => !li.dataset.lxNavExtra);
    const learning = allLis.find((li) => (li.querySelector("a")?.getAttribute("href") || "").includes("/learning"));
    const business = allLis.find((li) => /For Business/i.test(li.textContent || ""));
    [learning, business].forEach((li) => li && (li.dataset.lxNavMoved = "1"));
    if (!notif || !model) return;
    const here = location.pathname;
    let after = notif;
    for (const [key, label, href, re] of NAV_EXTRAS) {
      let li = ul.querySelector(`[data-lx-nav-extra="${key}"]`);
      if (!li) {
        li = model.cloneNode(true);
        li.dataset.lxNavExtra = key;
        li.dataset.lxKeep = "1";
        li.querySelectorAll("[data-lx-act],[data-lx-btn]").forEach((n) => { delete n.dataset.lxAct; delete n.dataset.lxBtn; });
        const a = li.querySelector("a");
        a.setAttribute("href", href);
        a.setAttribute("aria-label", label);
        a.removeAttribute("aria-current");
        const svg = li.querySelector("svg");
        if (svg) svg.outerHTML = xIcon(key, 26);
        setNavLabel(li, label);
        dropBadges(li, a);
      }
      const on = re.test(here);
      const a = li.querySelector("a");
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      if (after.nextElementSibling !== li) after.after(li);
      after = li;
    }
    ensureMoreItem(ul, after, model, business, learning);
    ensureAccount(nav);
  }

  // X's account button at the bottom of the rail: avatar, bold name, gray @handle and "...".
  // LinkedIn's button only says "Me", so the name and profile slug are read from the
  // profile card in the right column (kept in localStorage for pages without that card).
  function readMe() {
    let me = null;
    for (const el of document.querySelectorAll('aside a[href*="/in/"] *')) {
      if (el.childElementCount || !(el.textContent || "").trim() || parseFloat(getComputedStyle(el).fontSize) < 18) continue;
      const m = /\/in\/([^/?#]+)/.exec(el.closest("a").getAttribute("href") || "");
      if (m) {
        me = { name: el.textContent.trim(), handle: "@" + decodeURIComponent(m[1]) };
        const card = el.closest('[data-lx-card="side"]');
        if (card && !card.dataset.lxProfileCard) card.dataset.lxProfileCard = "1";
        break;
      }
    }
    try {
      if (me) localStorage.setItem("lxMe", JSON.stringify(me));
      else me = JSON.parse(localStorage.getItem("lxMe") || "null");
    } catch (_) {}
    return me;
  }
  function ensureAccount(nav) {
    const li = nav.querySelector("li[data-lx-account]") || [...nav.querySelectorAll("li")].find((l) => !l.dataset.lxNavExtra &&
      l.querySelector("figure, img") && /^Me$/i.test((l.textContent || "").trim()));
    const btn = li && li.querySelector("button, a");
    if (!btn) return;
    const me = readMe();
    if (!me) return;
    let box = btn.querySelector(".lx-me");
    if (!box) {
      box = document.createElement("span");
      box.className = "lx-me";
      box.dataset.lxKeep = "1";
      box.innerHTML = '<span class="lx-me-name"></span><span class="lx-me-handle"></span>';
      btn.appendChild(box);
      const dots = document.createElement("span");
      dots.className = "lx-me-dots";
      dots.dataset.lxKeep = "1";
      dots.innerHTML = '<svg viewBox="0 0 24 24" width="18.75" height="18.75" fill="currentColor" aria-hidden="true"><path d="M3 12c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2zm9 2c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm7 0c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2z"/></svg>';
      btn.appendChild(dots);
      li.dataset.lxAccount = "1";
      // Older pages: LinkedIn's Me dropdown sometimes opens empty from the rail.
      // If it does, show the account essentials in an X-style menu instead.
      if (btn.classList.contains("global-nav__primary-link-me-menu-trigger")) {
        btn.addEventListener("click", () => setTimeout(() => {
          const c = document.querySelector(".global-nav__me-content");
          if (c && !c.children.length && btn.getAttribute("aria-expanded") === "true") {
            btn.click(); // close the empty dropdown
            accountMenu(btn);
          }
        }, 700));
      }
    }
    const n = box.querySelector(".lx-me-name"), h = box.querySelector(".lx-me-handle");
    if (n.textContent !== me.name) n.textContent = me.name;
    if (h.textContent !== me.handle) h.textContent = me.handle;
  }

  function ensureMoreItem(ul, after, model, business, learning) {
    let li = ul.querySelector('[data-lx-nav-extra="more"]');
    if (!li) {
      li = model.cloneNode(true);
      li.dataset.lxNavExtra = "more";
      li.dataset.lxKeep = "1";
      const a = li.querySelector("a");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = a.className;
      btn.innerHTML = a.innerHTML;
      btn.setAttribute("aria-label", "More");
      btn.setAttribute("aria-haspopup", "menu");
      a.replaceWith(btn);
      const svg = btn.querySelector("svg");
      if (svg) svg.outerHTML = xIcon("more", 26);
      setNavLabel(btn, "More");
      dropBadges(li, btn);
      btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); toggleMoreMenu(btn); });
    }
    li._lxBusiness = business;
    li._lxLearning = learning;
    if (after.nextElementSibling !== li) after.after(li);
  }

  function accountMenu(btn) {
    let pop = document.getElementById("lx-more-pop");
    if (pop) { pop.remove(); return; }
    pop = document.createElement("div");
    pop.id = "lx-more-pop";
    pop.dataset.lxKeep = "1";
    pop.setAttribute("role", "menu");
    for (const [label, href] of [["View profile", "/in/me/"], ["Settings and privacy", "/mypreferences/d/categories/account"], ["Sign out", "/m/logout/"]]) {
      const a = document.createElement("a");
      a.className = "lx-more-item";
      a.setAttribute("role", "menuitem");
      a.href = href;
      a.textContent = label;
      pop.appendChild(a);
    }
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.round(r.left) + "px";
    pop.style.top = Math.max(8, Math.round(r.top - pop.offsetHeight - 8)) + "px";
    setTimeout(() => document.addEventListener("click", function close(ev) {
      if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", close, true); }
    }, true), 0);
  }

  function toggleMoreMenu(btn) {
    let pop = document.getElementById("lx-more-pop");
    if (pop) { pop.remove(); return; }
    const li = btn.closest("li");
    pop = document.createElement("div");
    pop.id = "lx-more-pop";
    pop.dataset.lxKeep = "1";
    pop.setAttribute("role", "menu");
    const items = [
      ["business", "For Business", () => { const b = li._lxBusiness && li._lxBusiness.querySelector("button, a"); if (b) b.click(); }],
      ["learning", "Learning", "/learning/"],
      ["settings", "Settings and privacy", "/mypreferences/d/categories/account"],
    ];
    for (const [key, label, go] of items) {
      const el = document.createElement(typeof go === "string" ? "a" : "button");
      el.className = "lx-more-item";
      el.setAttribute("role", "menuitem");
      if (typeof go === "string") el.href = go; else { el.type = "button"; el.addEventListener("click", () => { pop.remove(); go(); }); }
      el.innerHTML = xIcon(key, 24) + `<span>${label}</span>`;
      pop.appendChild(el);
    }
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.round(r.left) + "px";
    pop.style.top = Math.max(8, Math.round(Math.min(r.top, window.innerHeight - pop.offsetHeight - 8))) + "px";
    setTimeout(() => document.addEventListener("click", function close(ev) {
      if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", close, true); }
    }, true), 0);
  }

  // X's "Post" pill under the rail. It opens LinkedIn's own "Start a post" composer.
  function ensurePostButton() {
    const nav = document.querySelector('[data-testid="primary-nav"]') || document.querySelector("#global-nav");
    let btn = document.getElementById("lx-postbtn");
    if (!nav) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "lx-postbtn";
      btn.dataset.lxKeep = "1";
      btn.type = "button";
      btn.setAttribute("aria-label", "Start a post");
      btn.innerHTML = '<span class="lx-postbtn-label">Post</span>';
      btn.addEventListener("click", () => {
        const start = document.querySelector('[aria-label="Start a post"]:not(#lx-postbtn)') ||
          document.querySelector(".share-box-feed-entry__trigger");
        if (start) start.click(); else location.href = "/feed/?shareActive=true";
      });
      document.body.appendChild(btn);
    }
    const items = nav.querySelectorAll("li");
    let bottom = 0;
    items.forEach((li) => {
      const r = li.getBoundingClientRect();
      if (r.height && r.bottom > bottom && r.bottom < window.innerHeight - 120) bottom = r.bottom;
    });
    if (bottom) btn.style.top = Math.round(bottom + 16) + "px";
  }

  // X's right column sticks by its bottom edge: once scrolled past, the last
  // card stays in view. Sticky top = viewport height minus column height.
  function stickAside() {
    const a = document.querySelector('aside[aria-label="Aside"]');
    if (!a) return;
    const top = Math.min(56, window.innerHeight - a.offsetHeight - 16);
    const v = top + "px";
    if (a.style.getPropertyValue("--lx-aside-top") !== v) a.style.setProperty("--lx-aside-top", v);
  }

  // PERF: roots = changed subtrees (null = whole page). Page-wide helpers run
  // once per batch instead of once per added node.
  // Server-rendered pages (profile, post details...) are hydrated by React after load.
  // Nodes we add inside its tree before then make hydration fail (React error #418) and
  // React re-renders the page from scratch. So elements we insert wait until the page has
  // loaded and gone idle; tagging (attributes only) starts at once.
  let hydrated = document.readyState === "complete";
  const markHydrated = () => { if (!hydrated) { hydrated = true; tagAll(); } };
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300));
  if (!hydrated) window.addEventListener("load", () => idle(() => idle(markHydrated)));

  function tagAll(roots) {
    if (!enabled || !document.body) return;
    const scopes = roots || [document];
    scopes.forEach(tagActions);
    tagPosts(cardsFor(roots));
    tagTabs();
    tagChips();
    tagComposer();
    if (hydrated) { ensureNavExtras(); ensurePostButton(); }
    syncSavedFromMenu();
    stickAside();
    scopes.forEach(tagButtons);
    scopes.forEach(tagCards);
    scopes.forEach(sweep);
  }
  // keep only the outermost of the changed nodes
  function topRoots(nodes) {
    const set = new Set();
    for (const n of nodes) if (n.isConnected) set.add(n.parentElement || n);
    const out = [];
    for (const n of set) {
      let p = n.parentElement, inner = false;
      while (p) { if (set.has(p)) { inner = true; break; } p = p.parentElement; }
      if (!inner) out.push(n);
    }
    return out;
  }


  /* ----------------------------------------------------------- shadow root */
  let shadowDark = "", shadowLight = "", shadowCss = "";
  const pickShadow = () => { shadowCss = shadowDark && (light ? shadowDark + shadowLight : shadowDark); };
  Promise.all(["x-shadow.css", "x-shadow-light.css"].map((f) => fetch(chrome.runtime.getURL(f)).then((r) => r.text())))
    .then(([d, l]) => { shadowDark = d; shadowLight = l; pickShadow(); styleShadow(); })
    .catch(() => {});

  function styleShadow() {
    document.querySelectorAll("#interop-outlet, [data-testid='interop-shadowdom']").forEach((host) => {
      const sr = host.shadowRoot;
      if (!sr) return;
      let st = sr.getElementById("lx-shadow");
      if (!enabled) { st?.remove(); return; }
      if (!shadowCss) return;
      if (!st) {
        st = document.createElement("style");
        st.id = "lx-shadow";
      }
      if (st.__lxCss !== shadowCss) { st.textContent = shadowCss; st.__lxCss = shadowCss; }
      if (st !== sr.lastElementChild && st.nextElementSibling?.tagName !== "STYLE") sr.appendChild(st);
      else if (!st.isConnected) sr.appendChild(st);
    });
  }

  /* ---------------------------------------------------------------- switch */
  function setMode(mode) {
    const next = mode === "light";
    if (next === light && ROOT.classList.contains("lx-light") === light) return;
    light = next;
    ROOT.classList.toggle("lx-light", light);
    pickShadow();
    // The safety-net sweep judged colours under the old mode: look again.
    swept = new WeakSet();
    document.querySelectorAll("[data-lx-light], [data-lx-dark]").forEach((el) => { delete el.dataset.lxLight; delete el.dataset.lxDark; });
    if (enabled) { buildTokens(); styleShadow(); if (document.body) requestAnimationFrame(() => tagAll()); }
  }

  function apply(on) {
    enabled = on !== false;
    ROOT.classList.toggle(ON, enabled);
    if (enabled) {
      if (!tokenStyle.isConnected) (document.head || ROOT).appendChild(tokenStyle);
      buildTokens();
      tagAll();
    } else {
      tokenStyle.remove();
    }
    styleShadow();
  }

  apply(true); // default on, before first paint (avoids a white flash)

  /* ------------------------------------------------- follow LinkedIn's theme */
  // "mode" in storage is "auto" (default: follow LinkedIn's Settings > Display > Dark mode),
  // "dark" or "light". LinkedIn marks its resolved choice ("Device settings" already resolved
  // against the OS) on <body data-color-scheme> in the new app and with
  // html.theme--dark / theme--mercado-dark on legacy (Ember) pages. Only the page reads it; the Messaging
  // iframe and the popup get it from storage.local "liScheme".
  const TOP = window.top === window;
  let userMode = "auto";
  let ready = false; // storage answered: until then the cached lxMode stands
  let liScheme = null;
  try { liScheme = localStorage.getItem("lxLiScheme"); } catch (_) {}
  const osScheme = () => (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  function readLinkedIn() {
    const v = document.body && document.body.getAttribute("data-color-scheme");
    if (v === "dark" || v === "light") return v;
    const c = ROOT.classList;
    if (c.contains("theme--mercado-dark") || c.contains("theme--dark")) return "dark";
    if (c.contains("theme--mercado-light") || c.contains("theme--light")) return "light";
    if (c.contains("artdeco") && document.body) return "light"; // legacy page with no dark class
    return null;
  }
  function resolve() {
    if (!ready) return;
    const eff = userMode === "light" || userMode === "dark" ? userMode : liScheme || osScheme();
    setMode(eff);
    try { localStorage.setItem("lxMode", eff); } catch (_) {}
  }
  function detect() {
    const s = readLinkedIn();
    if (!s || s === liScheme) return;
    liScheme = s;
    try { localStorage.setItem("lxLiScheme", s); } catch (_) {}
    chrome.storage.local.set({ liScheme: s });
    resolve();
  }
  // Picking Dark or Light in the popup also sets LinkedIn's own Dark mode preference
  // (Settings > Display > Dark mode: Always on / Always off). LinkedIn keeps that per device in
  // the li_theme cookie (dark | light | system), written by its settings page with no server
  // call, so this writes the same cookie the same way. Auto, or the theme switched off, leaves
  // LinkedIn's choice alone.
  function syncLinkedIn() {
    if (!TOP || !enabled || (userMode !== "dark" && userMode !== "light") || location.hostname !== "www.linkedin.com") return;
    if (new RegExp("(?:^|; )li_theme=" + userMode + "(?:;|$)").test(document.cookie)) return;
    const tail = "; path=/; domain=www.linkedin.com; expires=" + new Date(Date.now() + 180 * 864e5).toUTCString() + "; secure";
    document.cookie = "li_theme=" + userMode + tail;
    document.cookie = "li_theme_set=user" + tail;
    // LinkedIn's page keeps its old scheme until reload; record the new choice for Auto and the popup.
    liScheme = userMode;
    try { localStorage.setItem("lxLiScheme", userMode); } catch (_) {}
    chrome.storage.local.set({ liScheme: userMode });
  }
  // The last resolved mode is cached locally so a light page doesn't flash dark before storage answers.
  try { if (localStorage.getItem("lxMode") === "light") setMode("light"); } catch (_) {}
  chrome.storage.sync.get({ enabled: true, mode: "auto" }, (v) => { userMode = v.mode; ready = true; resolve(); apply(v.enabled); syncLinkedIn(); });
  chrome.storage.onChanged.addListener((c, a) => {
    if (a === "sync" && c.enabled) apply(c.enabled.newValue); // first: a sync while off must not touch LinkedIn
    if (a === "sync" && c.mode) { userMode = c.mode.newValue || "auto"; resolve(); }
    if (a === "sync" && (c.mode || c.enabled)) syncLinkedIn();
    if (a === "local" && c.liScheme && !TOP && c.liScheme.newValue !== liScheme) { liScheme = c.liScheme.newValue; resolve(); }
  });
  if (TOP) {
    const watchBody = new MutationObserver(detect);
    let watched = null;
    const hookBody = () => {
      if (document.body && document.body !== watched) {
        watched = document.body;
        watchBody.observe(watched, { attributes: true, attributeFilter: ["data-color-scheme"] });
      }
      detect();
    };
    new MutationObserver(hookBody).observe(ROOT, { attributes: true, attributeFilter: ["class"], childList: true });
    hookBody();
    document.addEventListener("DOMContentLoaded", hookBody);
    // "Device settings": LinkedIn re-resolves when the OS flips; look again once it has.
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => setTimeout(() => { detect(); resolve(); }, 300));
  } else {
    chrome.storage.local.get({ liScheme: null }, (v) => { if (v.liScheme && v.liScheme !== liScheme) { liScheme = v.liScheme; resolve(); } });
  }

  // LinkedIn is a single-page app: keep tagging as it renders new content.
  let queued = false;
  const pending = new Set();
  new MutationObserver((muts) => {
    if (!enabled) return;
    for (const m of muts) m.addedNodes.forEach((n) => n.nodeType === 1 && !(n.dataset && n.dataset.lxKeep) && n.id !== "lx-tokens" && pending.add(n));
    if (!pending.size) return;
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      if (!tokenStyle.textContent) buildTokens();
      if (!tokenStyle.isConnected && document.head) document.head.appendChild(tokenStyle);
      const nodes = [...pending];
      pending.clear();
      if (nodes.length > 150) tagAll();
      else { const roots = topRoots(nodes); if (roots.length) tagAll(roots); }
      styleShadow();
    }, 120);
  }).observe(ROOT, { childList: true, subtree: true });

  // LinkedIn opens a post's comments when you react to it. X only opens replies from the
  // reply button, so a reaction marks the post and CSS keeps its comments hidden until
  // the reply button is pressed.
  let reactPost = null; // the reactions picker may open outside the post (see followPicker)
  document.addEventListener("mouseover", (e) => {
    const like = e.target instanceof Element && e.target.closest('[data-lx-act="like"]');
    if (like) { reactPost = like.closest("[data-lx-post]"); reactLike = like; followPicker(); }
  }, true);

  // LinkedIn's reactions picker is a fixed <ul> outside the post. Tag it while it is open
  // so a reaction picked from it counts as a reaction on the hovered post.
  let reactLike = null, pickerLoop = 0;
  const findPicker = () => {
    for (const b of document.querySelectorAll('button[aria-label="Celebrate"]')) {
      const ul = b.closest("ul");
      if (ul && !ul.closest("[data-lx-post]") && getComputedStyle(ul).position === "fixed") return ul;
    }
    return null;
  };
  function followPicker() {
    if (pickerLoop) return;
    let idle = 0;
    const step = () => {
      const ul = findPicker();
      if (ul && reactLike && reactLike.isConnected) {
        idle = 0;
        ul.dataset.lxReactPicker = "1"; // tag only, so a pick counts as a reaction (see click handler)
      } else if (++idle > 120) { pickerLoop = 0; return; } // ~2s with no picker: stop
      pickerLoop = requestAnimationFrame(step);
    };
    pickerLoop = requestAnimationFrame(step);
  }
  document.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    let post = t.closest("[data-lx-post]");
    const inPicker = t.closest('[data-lx-react-picker], [aria-label*="reaction" i], [role="toolbar"]');
    if (!post && reactPost && inPicker) post = reactPost;
    if (!post) return;
    if (t.closest('[data-lx-act="reply"]')) { delete post.dataset.lxNoComments; delete post.dataset.lxNoReplyBox; openReply(post); return; }
    // sending the reply closes the reply window, like X
    if (post.dataset.lxReplying && t.closest("[data-lx-compose] button") &&
        /^(Comment|Post|Reply)$/i.test((t.closest("button").textContent || "").trim())) setTimeout(() => closeReply(post), 800);
    const reacting = t.closest('[data-lx-act="like"], [data-lx-bar] button[aria-label="Open reactions menu"], [data-lx-react-picker]') ||
      (t.closest('[role="toolbar"], [aria-label*="reaction" i]') && !t.closest("[data-lx-c-region]"));
    if (reacting) {
      if (!post.querySelector("[data-lx-comment]")) post.dataset.lxNoComments = "1";
      else post.dataset.lxNoReplyBox = "1"; // keep the preview reply, hide the box and sort LinkedIn adds
    }
  }, true);

  // ---- X-style reply window ---------------------------------------------------
  // X replies in a modal: the original post (text only), a thread line from its author's
  // avatar down to yours, "Replying to @handle", then "Post your reply" with the icon row
  // and a Reply pill. Here the post itself is lifted into a centred modal (a spacer keeps
  // the feed from jumping) and LinkedIn's own comment box does the sending.
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M10.59 12L4.54 5.96l1.42-1.42L12 10.59l6.04-6.05 1.42 1.42L13.41 12l6.05 6.04-1.42 1.42L12 13.41l-6.04 6.05-1.42-1.42L10.59 12z"/></svg>';
  let replyPost = null;
  function handleOf(post) {
    const a = post.querySelector('[data-lx-part="header"] a[href*="/in/"], [data-lx-part="header"] a[href*="/company/"]');
    const m = a && /\/(in|company)\/([^/?#]+)/.exec(a.getAttribute("href") || "");
    return m ? "@" + decodeURIComponent(m[2]) : ((post.querySelector("[data-lx-name]") || {}).textContent || "").trim();
  }
  function openReply(post) {
    if (replyPost === post) return;
    if (replyPost) closeReply(replyPost);
    replyPost = post;
    const sp = document.createElement("div");
    sp.className = "lx-reply-spacer";
    sp.dataset.lxKeep = "1";
    sp.style.height = post.offsetHeight + "px";
    post.before(sp);
    const bd = document.createElement("div");
    bd.id = "lx-reply-backdrop";
    bd.dataset.lxKeep = "1";
    bd.addEventListener("click", () => closeReply(post));
    document.body.appendChild(bd);
    const x = document.createElement("button");
    x.type = "button";
    x.id = "lx-reply-close";
    x.dataset.lxKeep = "1";
    x.setAttribute("aria-label", "Close");
    x.innerHTML = CLOSE_SVG;
    x.addEventListener("click", () => closeReply(post));
    document.body.appendChild(x);
    const to = document.createElement("div");
    to.className = "lx-replying-to";
    to.dataset.lxKeep = "1";
    to.innerHTML = 'Replying to <span></span>';
    to.querySelector("span").textContent = handleOf(post);
    const text = post.querySelector('[data-lx-part="text"]') || post.querySelector('[data-lx-part="header"]');
    if (text) text.after(to);
    post._lxReply = { sp, bd, x, to };
    post.dataset.lxReplying = "1";
    const tick = () => {
      if (replyPost !== post) return;
      const r = post.getBoundingClientRect();
      x.style.left = Math.round(r.left + 8) + "px";
      x.style.top = Math.round(r.top + 8) + "px";
      threadLine(post, post.querySelector("[data-lx-compose] figure"));
      const ed = post.querySelector("[data-lx-compose] [contenteditable]");
      if (ed && !post._lxFocused) { post._lxFocused = true; ed.focus(); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function closeReply(post) {
    const r = post._lxReply;
    if (r) { r.sp.remove(); r.bd.remove(); r.x.remove(); r.to.remove(); }
    post._lxReply = null;
    post._lxFocused = false;
    delete post.dataset.lxReplying;
    delete post.dataset.lxThread;
    post.dataset.lxNoComments = "1"; // back in the timeline the post shows no comment box, like X
    if (replyPost === post) replyPost = null;
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && replyPost) closeReply(replyPost); }, true);

  // Thread line from the author's avatar down to the next avatar (first reply, or your
  // reply box), like X's conversation line. Positions come from layout, so CSS gets vars.
  function threadLine(post, target) {
    const a = post.querySelector('[data-lx-part="header"] figure');
    if (!a || !target || !target.getBoundingClientRect().height) { if (post.dataset.lxThread) delete post.dataset.lxThread; return; }
    const p = post.getBoundingClientRect(), ar = a.getBoundingClientRect(), tr = target.getBoundingClientRect();
    const top = Math.round(ar.bottom - p.top + post.scrollTop + 4);
    const h = Math.max(0, Math.round(tr.top - ar.bottom - 8));
    post.style.setProperty("--lx-th-top", top + "px");
    post.style.setProperty("--lx-th-h", h + "px");
    post.style.setProperty("--lx-th-left", Math.round(ar.left - p.left + ar.width / 2 - 1) + "px");
    if (!post.dataset.lxThread) post.dataset.lxThread = "1";
  }
  // created on first use (tagComments can run before this point in the script)
  function threadObserver() {
    if (!("ResizeObserver" in window)) return null;
    return (threadObserver.ro = threadObserver.ro || new ResizeObserver((entries) => {
      for (const e of entries) {
        const post = e.target;
        if (post.dataset.lxReplying) continue;
        threadLine(post, post.querySelector("[data-lx-comment] [data-lx-c-avatar] figure"));
      }
    }));
  }

  // Keep our class if LinkedIn rewrites <html class>.
  new MutationObserver(() => {
    if (enabled && !ROOT.classList.contains(ON)) ROOT.classList.add(ON);
  }).observe(ROOT, { attributes: true, attributeFilter: ["class"] });

  // Tokens are only readable once LinkedIn's stylesheet has loaded.
  document.addEventListener("DOMContentLoaded", () => { buildTokens(); tagAll(); });
  window.addEventListener("load", () => { buildTokens(); tagAll(); });
  // Layout-only helpers depend on the viewport, so redo them on resize.
  let rz = 0;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { if (enabled) { if (hydrated) ensurePostButton(); stickAside(); } }, 150);
  });
})();
