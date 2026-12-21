// Robbie, the RUSTUP teaching assistant: the dock, the speech bubble and the tip deck.
// He says a small hello on the first visit only; after that he talks when he's tapped or reacts to what you do.
// The 3D body (robbie3d.js) plugs into RobbieTA.body once it loads; until then a still render stands in.
(function () {
  const base = document.body.dataset.base || ".";
  const page = window.ROBBIE_PAGE || {};
  const rust = Number(document.body.dataset.rust || 0);
  const rustNames = ["Factory fresh", "Rained on", "Streaky", "Half rust", "Shedding parts", "Mostly flakes"];
  const rustPct = [0, 15, 32, 50, 72, 95][rust] ?? 0;

  const dock = document.createElement("div");
  dock.className = "robbie-dock";
  dock.innerHTML = `<img class="fallback" src="${base}/assets/img/robbie-front.jpg" alt="Robbie, the course robot. Tap for help." tabindex="0" role="button">
    <span class="rust-chip" title="${rustNames[rust] || ""}: how much of Robbie is rust this session">Rust ${rustPct}%</span>`;
  document.body.appendChild(dock);

  let bubble = null, tipIdx = 0, eliIdx = 0, hypeIdx = 0, danceIdx = 0;
  // He alternates between his two routines, so the lines alternate too.
  const DANCE_LINES = [
    "Engaging groove subroutine. Please keep arms and legs inside the borrow checker.",
    "Ownership of this dance floor has been transferred to me. No borrowing."
  ];
  const defaults = {
    greeting: "Beep. I'm Robbie, your teaching assistant. Tap a button and I'll help.",
    tips: ["Read compiler errors from the top. The first one is usually the real one; the rest are its fan club."],
    eli5: ["Rust is a language that checks your work before it runs, like a friend who proofreads before you hit send."],
    hype: ["You compiled something today. That's more than most toasters ever do."]
  };
  const P = Object.assign({}, defaults, page);

  // The balloon deflates back into Robbie's head, then leaves the page.
  function close() {
    const me = bubble; if (!me) return;
    bubble = null;
    me.classList.add("out");
    let gone = false;
    const drop = () => { if (!gone) { gone = true; me.remove(); } };
    me.addEventListener("animationend", drop);
    setTimeout(drop, 450);
  }
  const shrink = close;
  function say(html, opts) {
    opts = opts || {};
    // A new line while the balloon is already up swaps in place with a small bounce; otherwise it inflates.
    const swap = !!bubble && !bubble.classList.contains("mini") && !opts.mini;
    if (bubble) { bubble.remove(); bubble = null; }
    bubble = document.createElement("div");
    bubble.className = "bubble" + (opts.mini ? " mini" : "") + (swap ? " swap" : ""); bubble.setAttribute("role", "status");
    bubble.innerHTML = opts.mini
      ? `<b class="who">ROBBIE</b><div class="msg">${html}</div>`
      : `<button class="x" type="button" aria-label="Close">×</button><b class="who">ROBBIE</b><div class="msg">${html}</div>
      <div class="acts">
        <button type="button" data-a="tip">Give me a tip</button>
        <button type="button" data-a="eli5">Explain it simply</button>
        <button type="button" data-a="hype">Hype me up</button>
        <button type="button" data-a="dance">Dance</button>
      </div>`;
    document.body.appendChild(bubble);
    if (!opts.mini) {
      bubble.querySelector(".x").onclick = close;
      bubble.querySelectorAll(".acts button").forEach(b => b.onclick = () => act(b.dataset.a));
    }
    if (opts.emote) emote(opts.emote);
    if (opts.ttl) { const me = bubble; setTimeout(() => { if (bubble === me) close(); }, opts.ttl); }
  }
  function act(a) {
    if (a === "tip") { say(P.tips[tipIdx++ % P.tips.length], { emote: "think" }); }
    if (a === "eli5") { say(P.eli5[eliIdx++ % P.eli5.length], { emote: "look" }); }
    if (a === "hype") { say(P.hype[hypeIdx++ % P.hype.length], { emote: "happy" }); }
    if (a === "dance") { say(DANCE_LINES[danceIdx++ % DANCE_LINES.length], { emote: "dance" }); }
  }
  function emote(name) { if (RobbieTA.body && RobbieTA.body.play) RobbieTA.body.play(name); }

  window.RobbieTA = {
    body: null, rust, rustName: rustNames[rust] || "",
    say, close, emote,
    tip() { act("tip"); },
    react(ok, msg) { say(msg || (ok ? "Correct! My cassette deck is playing a victory jingle." : "Not quite. Rust says no, kindly. Try again."), { emote: ok ? "happy" : "think", ttl: 7000 }); },
    greet() { say(P.greeting, { emote: "wave" }); }
  };

  dock.addEventListener("click", e => {
    if (!e.target.closest("canvas, .fallback")) return;
    // Tapping Robbie while his small hello is up opens the full bubble; otherwise a tap toggles it.
    if (bubble && !bubble.classList.contains("mini")) close(); else RobbieTA.greet();
  });
  dock.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("fallback")) { e.preventDefault(); RobbieTA.greet(); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });

  // Robbie only speaks up on his own once: a small hello on the visitor's first visit to the course.
  // It shrinks away as soon as they scroll, tap or type. Every other page load and reload stays quiet
  // until they tap him. With no storage at all he stays quiet too, so he never nags.
  function firstVisit() {
    const k = "rustup:met";
    for (const get of [() => localStorage, () => sessionStorage]) {
      try { const st = get(); if (st.getItem(k)) return false; st.setItem(k, "1"); return true; } catch (e) { /* try the next one */ }
    }
    return false;
  }
  if (firstVisit()) {
    setTimeout(() => {
      if (bubble) return; // something else already has him talking
      say(P.hello || "Hi, I'm Robbie, your teaching assistant. Tap me any time you're stuck.", { mini: true, emote: "wave" });
      const me = bubble;
      const evts = ["scroll", "wheel", "pointerdown", "keydown", "touchstart"];
      const done = e => {
        if (e && e.target && e.target.closest && e.target.closest(".robbie-dock, .bubble")) return;
        evts.forEach(t => removeEventListener(t, done, true));
        if (bubble === me) shrink();
      };
      evts.forEach(t => addEventListener(t, done, { capture: true, passive: true }));
      setTimeout(done, 12000);
    }, 1200);
  }
})();
