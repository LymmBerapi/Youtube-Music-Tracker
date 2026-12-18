// ===== History import (only runs when started from the dashboard) =====
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MAX_VIDEOS = 500;

function collectIds() {
  const ids = [], seen = new Set();
  document.querySelectorAll('a[href*="/watch?v="]').forEach(a => {
    const m = a.getAttribute("href").match(/[?&]v=([\w-]{11})/);
    if (m && !seen.has(m[1])) { seen.add(m[1]); ids.push(m[1]); }
  });
  return ids;
}

async function runImport() {
  console.log("[YT Tracker] Content script loaded on:", location.pathname);

  if (!location.pathname.includes("/feed/history")) {
    console.log("[YT Tracker] Not on history page. Exiting.");
    return;
  }

  // Wait 1 second to ensure Chrome storage has synced from the dashboard tab
  await sleep(1000);
  
  const { importRequest } = await chrome.storage.local.get("importRequest");
  console.log("[YT Tracker] importRequest flag is:", importRequest);

  if (!importRequest) {
    console.log("[YT Tracker] importRequest is false. Exiting.");
    return;
  }
  
  console.log("[YT Tracker] Starting import process!");
  await chrome.storage.local.set({ importRequest: false });

  // Create the red status box
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;top:70px;right:20px;z-index:99999;background:#e11d48;color:#fff;padding:12px 16px;border-radius:10px;font:14px sans-serif;box-shadow:0 4px 12px rgba(0,0,0,0.5)";
  document.body.appendChild(box);
  const say = t => { box.textContent = t; chrome.storage.local.set({ importStatus: t }); };

  // Step 1: scroll until no new videos load
  say("Starting... keep this tab open and focused");
  await sleep(2000); // Give YouTube time to render the first batch
  let count = 0, still = 0;
  
  window.focus();

  while (still < 4 && count < MAX_VIDEOS) {
    const scrollContainer = document.querySelector('#content') || document.scrollingElement;
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
    }

    // Simulate mouse wheel just in case
    const wheelEvent = new WheelEvent('wheel', { deltaY: 1500, bubbles: true, cancelable: true, view: window });
    document.dispatchEvent(wheelEvent);
    document.body.dispatchEvent(wheelEvent);

    await sleep(2500); 
    
    const n = collectIds().length;
    console.log(`[YT Tracker] Scrolled. Found ${n} videos total.`);
    
    still = n === count ? still + 1 : 0;
    count = n;
    say(`Scrolling history... ${n} videos found`);
  }

  // === THE FIX: Actually save the IDs before Step 2 ===
  const ids = collectIds().slice(0, MAX_VIDEOS);
  console.log(`[YT Tracker] Finished scrolling. Total unique videos found: ${ids.length}`);

  // Step 2: check each video and keep the music
  const stored = await chrome.storage.local.get(["songs", "blocked", "skipped"]);
  const have = stored.songs || {}, blocked = stored.blocked || {}, skippedOld = stored.skipped || {};
  const todo = ids.filter(id => !have[id] && !blocked[id] && !skippedOld[id]);
  
  const total = todo.length, newSongs = {}, newSkipped = {};
  const base = Date.now();
  let done = 0, added = 0;

  async function worker() {
    while (todo.length) {
      const id = todo.shift();
      try {
        const info = await getInfo(id);
        if (isMusic(info)) {
          const t = base - ids.indexOf(id) * 60000; // keeps history order
          newSongs[id] = { id, title: info.title, channel: info.channel, autoLang: info.lang, artist: info.artist, duration: info.duration, plays: 1, first: t, last: t, times: [] };
          added++;
        } else newSkipped[id] = 1;
      } catch (e) {
        console.error(`[YT Tracker] Failed to fetch ${id}:`, e);
      }
      done++;
      say(`Checking videos... ${done}/${total} (${added} songs added)`);
      await sleep(800);
    }
  }
  await Promise.all([worker(), worker(), worker()]);

  // Step 3: merge with the latest saved data
  const cur = await chrome.storage.local.get(["songs", "skipped"]);
  await chrome.storage.local.set({
    songs: { ...newSongs, ...(cur.songs || {}) },
    skipped: { ...newSkipped, ...(cur.skipped || {}) }
  });
  
  say(`Done! ${added} songs added from ${ids.length} history videos.`);
  setTimeout(() => box.remove(), 8000);
}

runImport();
// ===== Live Playback Tracking =====
let trackedThisVideo = false;

setInterval(async () => {
  // 1. Are we on a watch page?
  if (!location.pathname.includes("/watch")) return;

  // 2. Is the video playing?
  const video = document.querySelector('video');
  if (!video) return;

  // 3. Has it been playing for more than 30 seconds?
  if (video.currentTime > 30 && !video.paused) {
    if (trackedThisVideo) return; // Prevent double-tracking

    const id = new URLSearchParams(window.location.search).get('v');
    if (!id) return;

    trackedThisVideo = true;
    console.log("[YT Tracker] Watched 30s, checking if it's a song:", id);

    try {
      // Use the API to get the info
      const info = await getInfo(id);
      console.log("[YT Tracker] lang:", info.lang, "| artist:", info.artist);
      if (!isMusic(info)) {
        console.log("[YT Tracker] Not a song. Skipping.");
        return;
      }

      const stored = await chrome.storage.local.get(["songs", "blocked"]);
      const songs = stored.songs || {};
      const blocked = stored.blocked || {};

      if (blocked[id]) {
        console.log("[YT Tracker] Song is blocked. Skipping.");
        return;
      }

      const now = Date.now();
      if (songs[id]) {
        // Song exists, add a play
        songs[id].plays++;
        songs[id].last = now;
        songs[id].times.push(now);
        if (!songs[id].autoLang) songs[id].autoLang = info.lang;
        if (!songs[id].artist && !songs[id].artistSet && info.artist) songs[id].artist = info.artist;
        console.log("[YT Tracker] Play count increased for:", songs[id].title);
      } else {
        // New song
        songs[id] = { 
          id: id, 
          title: info.title, 
          channel: info.channel, 
          autoLang: info.lang,
          artist: info.artist,
          duration: info.duration, 
          plays: 1, 
          first: now, 
          last: now, 
          times: [now] 
        };
        console.log("[YT Tracker] New song tracked:", info.title);
      }
      
      // Save to database
      await chrome.storage.local.set({ songs });
    } catch (e) {
      console.error("[YT Tracker] Failed to track:", e);
    }
  }
}, 5000); // Check every 5 seconds

// Reset tracker when URL changes
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    trackedThisVideo = false;
  }
}).observe(document, { subtree: true, childList: true });