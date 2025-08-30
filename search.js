/* Full feature SmartSearch JS
   - Results-only Google CSE integration
   - Voice search, suggestions, trending/recent chips
   - SafeSearch, time filter, categories
   - Infinite scroll, spinner, skeletons
   - Save/bookmark drawer, export, clear
   - Modal preview + copy link
   - Back-to-top, theme toggle, confetti on first search
*/
(function () {
  // Helpers
  const $ = (s,r=document) => r.querySelector(s);
  const $$ = (s,r=document) => Array.from((r||document).querySelectorAll(s));
  const ls = { get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{ return d }}, set(k,v){localStorage.setItem(k,JSON.stringify(v))} };

  // DOM
  const input = $("#queryInput");
  const searchBtn = $("#searchBtn");
  const micBtn = $("#micBtn");
  const clearBtn = $("#clearBtn");
  const spinner = $("#loadingSpinner");
  const skeletons = $("#skeletons");
  const suggestBox = $("#suggestBox");
  const trendingChips = $("#trendingChips");
  const recentChips = $("#recentChips");
  const timeFilter = $("#timeFilter");
  const safeToggle = $("#safeToggle");
  const themeToggle = $("#themeToggle");
  const focusKey = $("#focusKey");
  const sentinel = $("#scrollSentinel");
  const backToTop = $("#backToTop");
  const savedDrawer = $("#savedDrawer");
  const openSaved = $("#openSaved");
  const closeSaved = $("#closeSaved");
  const savedList = $("#savedList");
  const exportSaved = $("#exportSaved");
  const clearSaved = $("#clearSaved");
  const previewModal = $("#previewModal");
  const previewFrame = $("#previewFrame");
  const closeModal = $("#closeModal");
  const copyLink = $("#copyLink");
  const openLink = $("#openLink");
  const yearEl = $("#year");

  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Keys & state
  const LS_RECENT = "smartsearch_recent";
  const LS_SAVED = "smartsearch_saved";
  const LS_THEME = "smartsearch_theme";
  const LS_SAFE = "smartsearch_safe";
  let currentMode = "all";
  let currentQuery = "";
  let firstSearchDone = false;
  let loadingMore = false;

  // sample trending
  const TRENDING = ["AI news today", "best electric cars 2025", "how to learn python fast", "iphone 16 leaks", "olympics highlights", "premier league table", "healthy meal prep ideas", "travel hacks 2025"];

  // Theme init
  const savedTheme = ls.get(LS_THEME,"light");
  if(savedTheme==="dark") document.documentElement.classList.add("dark"), themeToggle.checked = true;
  themeToggle?.addEventListener("change", () => {
    document.documentElement.classList.toggle("dark", themeToggle.checked);
    ls.set(LS_THEME, themeToggle.checked ? "dark" : "light");
  });

  // SafeSearch init
  const savedSafe = ls.get(LS_SAFE, true);
  safeToggle.checked = savedSafe;
  safeToggle.addEventListener("change", ()=> ls.set(LS_SAFE, safeToggle.checked));

  // Render chips
  function renderChips(){
    trendingChips.innerHTML = "";
    TRENDING.forEach(t => {
      const b = document.createElement("button"); b.className="chip"; b.textContent = t;
      b.addEventListener("click", ()=> setQueryAndSearch(t));
      trendingChips.appendChild(b);
    });
    recentChips.innerHTML = "";
    const recent = ls.get(LS_RECENT, []);
    recent.slice(0,10).forEach(t => {
      const b = document.createElement("button"); b.className="chip"; b.textContent = t;
      b.addEventListener("click", ()=> setQueryAndSearch(t));
      recentChips.appendChild(b);
    });
  }
  renderChips();

  function rememberQuery(q){
    let arr = ls.get(LS_RECENT, []);
    arr = [q, ...arr.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0,15);
    ls.set(LS_RECENT, arr);
    renderChips();
  }
  function setQueryAndSearch(q){ input.value = q; runSearch(q, true); }

  // Suggestions (local - recent + trending)
  input.addEventListener("input", () => {
    clearBtn.classList.toggle("hidden", !input.value);
    const v = input.value.trim();
    if (!v) { suggestBox.classList.remove("visible"); return; }
    const recent = ls.get(LS_RECENT, []);
    const list = [...recent, ...TRENDING].filter(s => s.toLowerCase().includes(v.toLowerCase()));
    const unique = Array.from(new Set(list)).slice(0,8);
    suggestBox.innerHTML = unique.map(s => `<button type="button" class="suggest-item">${escapeHtml(s)}</button>`).join("");
    suggestBox.classList.add("visible");
    $$(".suggest-item", suggestBox).forEach(btn => btn.addEventListener("click", () => setQueryAndSearch(btn.textContent)));
  });
  input.addEventListener("blur", ()=> setTimeout(()=> suggestBox.classList.remove("visible"),120));

  // Clear
  clearBtn.addEventListener("click", () => { input.value=""; clearBtn.classList.add("hidden"); input.focus(); });

  // Keyboard shortcuts
  focusKey.addEventListener("click", () => input.focus());
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== input) { e.preventDefault(); input.focus(); }
    if (e.key === "Escape") { input.value=""; suggestBox.classList.remove("visible"); }
    if (e.key === "Enter" && document.activeElement === input) { runSearch(input.value.trim(), true); }
  });

  // Voice search
  micBtn.addEventListener("click", () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert("Speech recognition not supported in this browser."); return; }
    const rec = new SR(); rec.lang = "en-US"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript;
      if (text) { input.value = text; runSearch(text, true); }
    };
    rec.onerror = () => {};
    rec.start();
  });

  // Tabs
  $$(".tab").forEach(t => t.addEventListener("click", () => {
    $$(".tab").forEach(x=>x.classList.remove("active"));
    t.classList.add("active");
    currentMode = t.dataset.mode;
    if (currentQuery) runSearch(currentQuery, false);
  }));

  // Spinner & skeletons
  function showLoading(){ spinner.classList.add("visible"); skeletons.innerHTML = ""; for(let i=0;i<5;i++){ const d=document.createElement("div"); d.className="skel"; skeletons.appendChild(d);} }
  function hideLoading(){ spinner.classList.remove("visible"); skeletons.innerHTML = ""; }

  // Confetti (simple)
  function fireConfetti(){
    try{
      const canvas = document.getElementById("confettiCanvas");
      const ctx = canvas.getContext("2d");
      canvas.width = innerWidth; canvas.height = innerHeight;
      const pieces = Array.from({length:160}, ()=>({x:Math.random()*canvas.width,y:-20-random(0,canvas.height*.3),r:3+Math.random()*6,s:1+Math.random()*3,a:Math.random()*Math.PI*2}));
      let f=0;
      function draw(){
        f++; ctx.clearRect(0,0,canvas.width,canvas.height);
        pieces.forEach(p=>{ p.y += p.s; p.x += Math.sin((f+p.a)/15)*.9; ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fillStyle = `hsl(${(p.x+p.y)%360} 80% 60%)`; ctx.fill(); });
        if (f<180) requestAnimationFrame(draw); else ctx.clearRect(0,0,canvas.width,canvas.height);
      }
      draw();
    }catch(e){/* no biggie */}
  }
  function random(a,b){ return a + Math.random()*(b-a) }

  // Build query modifiers
  function buildQuery(q){
    let extras = [];
    if (currentMode === "images") extras.push("images");
    if (currentMode === "news") extras.push("news");
    if (currentMode === "videos") extras.push("videos");
    if (safeToggle.checked) extras.push("-adult -explicit -nsfw");
    const t = timeFilter.value;
    if (t && t !== "any") extras.push(`more:${t}`);
    return [q, ...extras].join(" ");
  }

  // Run search using the named results element
  function runSearch(raw, fromUser=false){
    const q = raw?.trim();
    if (!q) return;
    currentQuery = q;
    showLoading();
    if (fromUser) { rememberQuery(q); if (!firstSearchDone) { firstSearchDone=true; fireConfetti(); } }

    // Execute in results-only element
    try {
      const elem = window.google && window.google.search && window.google.search.cse && window.google.search.cse.element && window.google.search.cse.element.getElement("results-only");
      const built = buildQuery(q);
      if (elem) elem.execute(built);
      else {
        // Fallback: set visible CSE input if present
        const cseInput = document.querySelector("input.gsc-input");
        const cseBtn = document.querySelector("button.gsc-search-button");
        if (cseInput && cseBtn) { cseInput.value = built; cseBtn.click(); }
      }
    } catch (err) {
      console.error("Search execute error", err);
    }
  }

  // Remember recent
  function rememberQuery(q){
    const arr = ls.get(LS_RECENT, []);
    const updated = [q, ...arr.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0,15);
    ls.set(LS_RECENT, updated);
    renderChips();
  }

  // CSE explicit render (results-only)
  window.__gcse = {
    parsetags: "explicit",
    callback: function(){
      try{
        google.search.cse.element.render({ div: "results-only", tag: "searchresults-only", attributes: { enableHistory: false } });
      }catch(e){ console.warn("CSE render failed", e) }
      hideLoading();
      // Observe results container ready
      observeResultsOnce();
    }
  };

  // Observe CSE results mutations to hide loader and attach enhancements
  const resultsObserver = new MutationObserver(() => {
    hideLoading();
    attachResultButtons();
  });
  function observeResultsOnce(){
    const box = document.querySelector(".gsc-resultsbox-visible") || document.querySelector(".gsc-resultsWrapper");
    if (box) resultsObserver.observe(box, { childList: true, subtree: true });
  }
  // attempt to observe repeatedly until available
  const readyInterval = setInterval(() => { if (document.querySelector(".gsc-resultsWrapper") || document.querySelector(".gsc-resultsbox-visible")) { observeResultsOnce(); clearInterval(readyInterval); } }, 300);

  // Infinite scroll: auto-click next
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!loadingMore && e.isIntersecting) {
        const nextBtn = document.querySelector(".gsc-cursor-next") || document.querySelector(".gsc-cursor-page.gsc-cursor-next");
        if (nextBtn) {
          loadingMore = true;
          showLoading();
          nextBtn.click();
          setTimeout(()=>{ loadingMore=false; hideLoading(); }, 1200);
        }
      }
    });
  }, { rootMargin: "1200px" });
  io.observe(sentinel);

  // Saved/bookmarks
  function getSaved(){ return ls.get(LS_SAVED, []); }
  function isSaved(url){ return getSaved().some(x => x.url === url); }
  function saveItem(item){ const list = getSaved(); if (list.some(x=>x.url===item.url)) return; ls.set(LS_SAVED, [item, ...list].slice(0,200)); renderSaved(); }
  function removeSaved(url){ ls.set(LS_SAVED, getSaved().filter(x=>x.url!==url)); renderSaved(); }
  function renderSaved(){
    const list = getSaved();
    savedList.innerHTML = "";
    if (!list.length) { const p = document.createElement("p"); p.textContent = "No saved items yet."; p.style.color = "var(--muted)"; savedList.appendChild(p); return; }
    list.forEach(item => {
      const div = document.createElement("div"); div.className = "drawer-item";
      div.innerHTML = `<a href="${item.url}" target="_blank" rel="noopener">${escapeHtml(item.title||item.url)}</a>
        <div style="margin-top:8px;display:flex;gap:8px">
          <button class="cta ghost" data-open="${item.url}">Open</button>
          <button class="cta danger" data-del="${item.url}">Remove</button>
        </div>`;
      savedList.appendChild(div);
    });
    // wire buttons
    $$(".drawer-item [data-open]").forEach(b => b.addEventListener("click", e => window.open(e.currentTarget.dataset.open, "_blank","noopener")));
    $$(".drawer-item [data-del]").forEach(b => b.addEventListener("click", e => removeSaved(e.currentTarget.dataset.del)));
  }
  renderSaved();

  openSaved.addEventListener("click", ()=> { savedDrawer.classList.add("open"); savedDrawer.setAttribute("aria-hidden","false"); renderSaved(); });
  closeSaved.addEventListener("click", ()=> { savedDrawer.classList.remove("open"); savedDrawer.setAttribute("aria-hidden","true"); });
  clearSaved.addEventListener("click", ()=> { if (confirm("Clear all saved items?")) { ls.set(LS_SAVED, []); renderSaved(); }});
  exportSaved.addEventListener("click", ()=> {
    const data = getSaved();
    const blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "smartsearch_saved.json"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  });

  // Attach Save & Preview buttons to each result card
  function attachResultButtons(){
    const cards = $$(".gsc-webResult.gsc-result");
    cards.forEach(card => {
      if (card.querySelector(".ss-enhance")) return; // already enhanced
      card.classList.add("ss-enhance");

      const link = card.querySelector(".gs-title a");
      const title = link?.innerText?.trim() ?? "";
      const url = link?.href;
      if (!url) return;

      // preview button
      const preview = document.createElement("button");
      preview.className = "preview-btn icon-btn";
      preview.textContent = "👁 Preview";
      preview.style.marginLeft = "8px";
      preview.addEventListener("click", () => openPreview(url, title));
      // save button
      const save = document.createElement("button");
      save.className = "save-btn";
      save.textContent = isSaved(url) ? "✔ Saved" : "☆ Save";
      save.addEventListener("click", () => {
        if (isSaved(url)) { removeSaved(url); save.textContent = "☆ Save"; }
        else { saveItem({ title, url }); save.textContent = "✔ Saved"; }
      });

      // append buttons to card - try to find snippet area else append to card
      const tgt = card.querySelector(".gs-bidi-start-align") || card;
      const wrap = document.createElement("div"); wrap.style.marginTop = "8px"; wrap.appendChild(preview); wrap.appendChild(save);
      tgt.appendChild(wrap);
    });
  }

  // Preview modal
  function openPreview(url, title){
    previewFrame.src = url;
    openLink.href = url;
    openLink.textContent = "Open";
    copyLink.onclick = async () => {
      try { await navigator.clipboard.writeText(url); alert("Link copied to clipboard"); }
      catch { alert("Unable to copy"); }
    };
    previewModal.classList.remove("hidden");
    previewModal.setAttribute("aria-hidden","false");
  }
  $("#closeModal").addEventListener("click", ()=> { previewModal.classList.add("hidden"); previewModal.setAttribute("aria-hidden","true"); previewFrame.src = ""; });

  // Back to top
  window.addEventListener("scroll", ()=> backToTop.classList.toggle("hidden", window.scrollY < 300));
  backToTop.addEventListener("click", ()=> window.scrollTo({ top: 0, behavior: "smooth" }));

  // Observe results for dynamic injection (already handled by resultsObserver)
  // Also ensure attach on load
  setTimeout(()=> attachResultButtons(), 1000);

  // Search button + ripple effect
  searchBtn.addEventListener("click", (e) => {
    const r = e.currentTarget.querySelector(".cta-ripple");
    if (r) r.animate([{ transform: "scale(0)", opacity: .4 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 520, easing: "ease-out" });
    runSearch(input.value.trim(), true);
  });

  // Keyboard enter
  input.addEventListener("keydown", (e)=> { if (e.key === "Enter") runSearch(input.value.trim(), true); });

  // Attempt to attach results observer when box appears
  function observeResultsContainer(){
    const box = document.querySelector(".gsc-resultsbox-visible") || document.querySelector(".gsc-resultsWrapper");
    if (box) resultsObserver.observe(box, { childList: true, subtree: true });
    else setTimeout(observeResultsContainer, 400);
  }
  observeResultsContainer();

  // Utility: escape html for safe insertion
  function escapeHtml(s){ return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

  // small convenience to re-render chips (after saving recents)
  function renderChips(){ renderChipsInternal(); }
  function renderChipsInternal(){
    trendingChips.innerHTML = "";
    TRENDING.forEach(t => {
      const b = document.createElement("button"); b.className="chip"; b.textContent=t; b.addEventListener("click", ()=> setQueryAndSearch(t));
      trendingChips.appendChild(b);
    });
    recentChips.innerHTML = "";
    const recents = ls.get(LS_RECENT, []);
    recents.slice(0,10).forEach(r => {
      const b = document.createElement("button"); b.className="chip"; b.textContent=r; b.addEventListener("click", ()=> setQueryAndSearch(r));
      recentChips.appendChild(b);
    });
  }
  renderChipsInternal();

  // small helper for numeric randomness used by confetti
  function randomRange(a,b){ return a + Math.random()*(b-a) }

  // Small guard: keep skeletons hidden until search begins
  hideLoading();

  // Expose runSearch for debugging
  window.smartSearchRun = runSearch;

})();
