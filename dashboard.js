/**
 * YouTube Music Tracker - Dashboard Controller
 * Modernized with UI UX Pro Max design principles & GSAP animations.
 * Preserves 100% of existing storage structure, heuristics, and actions.
 */

const $ = id => document.getElementById(id);
const esc = s => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const artist = s => s.artist || (s.channel || "Unknown").replace(/\s*-\s*Topic$/i, "").trim();

let songs = {};
const LANGS = ["Chinese", "Korean", "Japanese", "Malay/Indo", "Other"];
let chLang = {}; // learned language per artist
const reveal = () => { $("wrap").style.visibility = "visible"; };
setTimeout(reveal, 1500); // safety: the page never stays hidden if something goes wrong

// Format seconds into "M:SS"
function formatDuration(sec) {
  if (!sec || isNaN(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

// Relative time formatting for last played
function formatTimeAgo(timestamp) {
  if (!timestamp) return "Never played";
  const now = Date.now();
  const diff = now - timestamp;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return "Just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 2 * day) return "Yesterday";
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Determine language with multi-tier heuristic & artist voting
const langOf = s => {
  const own = s.autoLang && s.autoLang !== "Other" ? s.autoLang : "";
  const l = s.lang || own || (artist(s) !== "undefined" && chLang[artist(s)]) || detectLang(s.title + " " + s.channel);
  if (l === "Malay" || l === "Indonesian") return "Malay/Indo";
  if (l === "English") return "Other";
  return l || "Other";
};

// ============================================================================
// Load & Render Lifecycle
// ============================================================================

async function load() {
  const stored = await chrome.storage.local.get("songs");
  songs = stored.songs || {};
  
  let changed = false; // Tidy up legacy titles
  Object.values(songs).forEach(s => {
    const t = cleanTitle(s.title, s.channel, s.artist);
    if (t !== s.title) {
      s.title = t;
      changed = true;
    }
  });
  if (changed) {
    await chrome.storage.local.set({ songs });
  }
  render();
}

function render() {
  const all = Object.values(songs);
  const now = Date.now();
  const day = 864e5;

  // 1. Calculate artist-level language voting
  chLang = {};
  const votes = {};
  all.forEach(s => {
    const l = s.lang || s.autoLang;
    if (!l || l === "Other") return;
    const a = artist(s);
    if (!a || a === "undefined") return;
    votes[a] = votes[a] || {};
    votes[a][l] = (votes[a][l] || 0) + (s.lang ? 100 : 1);
  });
  for (const a in votes) {
    chLang[a] = Object.entries(votes[a]).sort((x, y) => y[1] - x[1])[0][0];
  }

  // 2. Metrics & Stats
  $("sSongs").textContent = all.length;
  
  // Total plays
  const totalPlays = all.reduce((a, s) => a + (s.plays || 0), 0);
  $("sPlays").textContent = totalPlays;

  // Plays this week (past 7 days)
  const weekPlays = all.reduce((a, s) => a + (s.times || []).filter(t => now - t < 7 * day).length, 0);
  $("sWeek").textContent = weekPlays;

  // Listening time = duration x plays
  const secs = all.reduce((a, s) => a + (s.duration || 0) * (s.plays || 1), 0);
  const hh = Math.floor(secs / 3600);
  const mm = Math.floor((secs % 3600) / 60);
  $("sTime").textContent = hh ? `${hh}h ${mm}m` : `${mm}m`;

  // Top artist
  const byArtist = {};
  all.forEach(s => {
    const a = artist(s);
    byArtist[a] = (byArtist[a] || 0) + (s.plays || 1);
  });
  const topArtists = Object.entries(byArtist).sort((a, b) => b[1] - a[1]);
  $("sTop").textContent = topArtists[0]?.[0] || "-";

  // 3. Top 10 Most Played (Podium top 3 + Leaderboard 4-10)
  const top10 = [...all].sort((a, b) => b.plays - a.plays || b.last - a.last).slice(0, 10);
  
  // Olympic Podium order: [1, 0, 2] -> 2nd (Silver, left), 1st (Gold, center), 3rd (Bronze, right)
  const podiumIndexes = [1, 0, 2];
  const medals = ["🥈", "🥇", "🥉"];
  const rankLabels = ["#2", "#1", "#3"];

  $("podium").innerHTML = podiumIndexes
    .filter(i => top10[i])
    .map(i => {
      const s = top10[i];
      const rank = i + 1;
      const medalIcon = medals[i];
      return `
        <div class="pod p${rank}">
          <div class="pod-badge" title="Rank ${rank}">${medalIcon}</div>
          <div class="pod-thumb-wrap">
            <img src="https://i.ytimg.com/vi/${s.id}/mqdefault.jpg" alt="${esc(s.title)}" loading="lazy">
            <a href="https://www.youtube.com/watch?v=${s.id}" target="_blank" class="pod-overlay" title="Play on YouTube" aria-label="Play ${esc(s.title)}">
              <div class="pod-play-btn">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg>
              </div>
            </a>
          </div>
          <a href="https://www.youtube.com/watch?v=${s.id}" target="_blank" class="pod-title" title="${esc(s.title)}">${esc(s.title)}</a>
          <span class="pod-artist" title="${esc(artist(s))}">${esc(artist(s))}</span>
          <span class="pod-plays">${s.plays} plays</span>
          <div class="step">
            <span class="step-num">${rank}</span>
          </div>
        </div>
      `;
    }).join("") || `<div class="empty-state"><p>No songs tracked yet.</p></div>`;

  // Leaderboard 4 to 10
  $("top10").innerHTML = top10.slice(3).map((s, idx) => `
    <div class="rk">
      <div class="rk-rank">${idx + 4}</div>
      <div class="rk-info">
        <a href="https://www.youtube.com/watch?v=${s.id}" target="_blank" class="rk-title" title="${esc(s.title)}">${esc(s.title)}</a>
        <span class="rk-artist">${esc(artist(s))}</span>
      </div>
      <span class="rk-plays">${s.plays}×</span>
    </div>
  `).join("");

  // 4. Top Artists Leaderboard (Top 5)
  const maxArtistPlays = topArtists[0]?.[1] || 1;
  $("artists").innerHTML = topArtists.slice(0, 5).map(([name, count], idx) => {
    const initials = Array.from(name).slice(0, 2).join("").toUpperCase();
    return `
      <div class="art">
        <div class="art-left">
          <div class="art-avatar">${esc(initials)}</div>
          <span class="art-name" title="${esc(name)}">${esc(name)}</span>
        </div>
        <b>${count} plays</b>
      </div>
    `;
  }).join("") || `<div class="empty-state"><p>No artist data yet</p></div>`;

  // 5. 14-Day Activity Bar Chart
  const days = [...Array(14)].map((_, i) => {
    const d = new Date(now - (13 - i) * day);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const counts = days.map(d =>
    all.reduce((a, s) => a + (s.times || []).filter(t => t >= d.getTime() && t < d.getTime() + day).length, 0)
  );
  const maxPlay = Math.max(1, ...counts);

  $("chart").innerHTML = counts.map((c, i) => {
    const dateStr = days[i].toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const heightPercent = c > 0 ? Math.max(8, (c / maxPlay) * 100) : 0;
    return `
      <div class="chart-col" tabindex="0" role="img" aria-label="${dateStr}: ${c} plays">
        <div class="chart-bar ${c === 0 ? "empty" : ""}" style="height:${heightPercent}%"></div>
        <div class="tooltip">${dateStr}: ${c} plays</div>
      </div>
    `;
  }).join("");

  $("lbl").innerHTML = days.map(d => `<span>${d.getDate()}</span>`).join("");

  // 6. Song Library Filtering, Sorting & Search
  const q = ($("q").value || "").trim().toLowerCase();
  const k = $("sort").value || "last";
  const filterLang = $("lang").value || "";

  // Show/hide clear search button
  if ($("qClear")) {
    $("qClear").style.display = q ? "block" : "none";
  }

  const filtered = all
    .filter(s => {
      const matchSearch = !q || (s.title + " " + (s.channel || "") + " " + artist(s)).toLowerCase().includes(q);
      const matchLang = !filterLang || langOf(s) === filterLang;
      return matchSearch && matchLang;
    })
    .sort((a, b) => {
      if (k === "title") return a.title.localeCompare(b.title);
      if (k === "first") return (b.first || 0) - (a.first || 0);
      if (k === "plays") return (b.plays || 0) - (a.plays || 0) || (b.last || 0) - (a.last || 0);
      return (b.last || 0) - (a.last || 0);
    });

  // Library Subbar Count
  if ($("libCount")) {
    if (q || filterLang) {
      $("libCount").textContent = `Showing ${filtered.length} of ${all.length} songs`;
    } else {
      $("libCount").textContent = `${all.length} tracks in collection`;
    }
  }

  // Render Song List Rows
  if (filtered.length === 0) {
    if (all.length === 0) {
      $("list").innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
          <h3>Your Library is Empty</h3>
          <p>Play any song for 30+ seconds on YouTube to track it automatically, or click "Import History" above.</p>
        </div>
      `;
    } else {
      $("list").innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <h3>No Songs Match Your Filters</h3>
          <p>Try clearing your search query or language filter.</p>
        </div>
      `;
    }
  } else {
    $("list").innerHTML = filtered.map(s => {
      const songLang = langOf(s);
      const durationBadge = s.duration ? `<span class="song-duration">${formatDuration(s.duration)}</span>` : "";
      const lastPlayedText = s.times && s.times.length
        ? `Played ${formatTimeAgo(s.last)} · ${new Date(s.last).toLocaleString()}`
        : "From history import";

      return `
          <div class="song" role="listitem" data-song-id="${s.id}">
          <div class="song-thumb">
            <img src="https://i.ytimg.com/vi/${s.id}/mqdefault.jpg" alt="" loading="lazy">
            ${durationBadge}
          </div>
          
          <div class="info">
            <a href="https://www.youtube.com/watch?v=${s.id}" target="_blank" title="${esc(s.title)}">${esc(s.title)}</a>
            <small title="${lastPlayedText}">
              <strong>${esc(artist(s))}</strong> · ${lastPlayedText}
            </small>
          </div>

          <select class="lg" data-lid="${s.id}" aria-label="Language tag">
            ${LANGS.map(l => `<option value="${l}" ${songLang === l ? "selected" : ""}>${l}</option>`).join("")}
          </select>

          <div class="plays" title="${s.plays} total plays">${s.plays}×</div>

          <button class="action-btn" data-edit="${s.id}" title="Edit artist name" aria-label="Edit artist">
            <svg viewBox="0 0 24 24" width="16" height="16" class="i"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>

          <button class="action-btn" data-id="${s.id}" title="Remove and block from tracking" aria-label="Remove song">
            <svg viewBox="0 0 24 24" width="16" height="16" class="i"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
      `;
    }).join("");
  }

  // ==========================================================================
  // GSAP Animations (UI UX Pro Max Standard)
  // ==========================================================================
  if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Initial Entrance Animation
    if (!window.animated && all.length) {
      window.animated = true;
      
      const tl = gsap.timeline({ defaults: { ease: "power3.out", clearProps: "transform,opacity" } });

      tl.from(".logo", { scale: 0, rotate: -180, duration: 0.7, ease: "back.out(1.7)" })
        .from(".brand-text h1, .brand-text .sub, .header-badge", { y: 20, opacity: 0, duration: 0.45, stagger: 0.08 }, "-=0.4")
        .from(".stat", { y: 24, opacity: 0, scale: 0.95, duration: 0.45, stagger: 0.06 }, "-=0.3")
        .from(".block, .row2 .card", { y: 24, opacity: 0, duration: 0.5, stagger: 0.1 }, "-=0.25")
        .from(".pod", { scale: 0.88, opacity: 0, duration: 0.45, stagger: 0.08, ease: "back.out(1.4)" }, "-=0.2")
        .from(".step", { scaleY: 0, transformOrigin: "bottom", duration: 0.45, stagger: 0.08 }, "-=0.3")
        .from(".chart-bar", { scaleY: 0, transformOrigin: "bottom", duration: 0.4, stagger: 0.02 }, "-=0.25")
        .from(".rk, .art", { x: -16, opacity: 0, duration: 0.3, stagger: 0.03 }, "-=0.2")
        .from(gsap.utils.toArray(".song").slice(0, 14), { y: 14, opacity: 0, duration: 0.3, stagger: 0.03 }, "-=0.2");

      // Number counters count up smoothly
      ["sSongs", "sPlays", "sWeek"].forEach(id => {
        const el = $(id);
        const targetVal = parseInt(el.textContent, 10) || 0;
        const obj = { val: 0 };
        gsap.to(obj, {
          val: targetVal,
          duration: 1.2,
          delay: 0.5,
          ease: "power2.out",
          onUpdate: () => { el.textContent = Math.round(obj.val); }
        });
      });
    }

    window.floatTween?.kill();
    window.floatTween = gsap.to(".p1 .pod-thumb-wrap", { y: -5, duration: 2.4, yoyo: true, repeat: -1, ease: "sine.inOut", delay: window.floatStarted ? 0 : 2.5 });
    window.floatStarted = true;
    // Filter, search, and sort re-animation
    const key = ($("q").value || "") + "|" + $("sort").value + "|" + $("lang").value;
    if (window.listKey !== undefined && key !== window.listKey) {
      gsap.from(gsap.utils.toArray(".song").slice(0, 15), {
        y: 12,
        opacity: 0,
        duration: 0.25,
        stagger: 0.02,
        clearProps: "transform,opacity"
      });
    }
    window.listKey = key;
  }
  reveal(); // show the page only after the data and the animation start states are ready
}

// ============================================================================
// Interactive Modals & Toast Handlers
// ============================================================================

let currentEditingId = null;

function openEditModal(id) {
  const song = songs[id];
  if (!song) return;
  currentEditingId = id;
  const modal = $("editModal");
  const input = $("editArtistInput");
  input.value = artist(song);
  modal.classList.add("active");
  setTimeout(() => input.focus(), 100);
}

function closeEditModal() {
  const modal = $("editModal");
  modal.classList.remove("active");
  currentEditingId = null;
}

async function saveArtistModal() {
  if (!currentEditingId || !songs[currentEditingId]) return;
  const input = $("editArtistInput");
  const name = input.value.trim();
  if (name) {
    songs[currentEditingId].artist = name;
    songs[currentEditingId].artistSet = true;
    await chrome.storage.local.set({ songs });
    showToast(`Updated artist to "${name}"`);
    render();
  }
  closeEditModal();
}

// Toast notification helper with Undo support
let lastRemovedSong = null;
let toastTimeout = null;

function showToast(message, undoAction = null) {
  const container = $("toastContainer");
  container.innerHTML = "";
  if (toastTimeout) clearTimeout(toastTimeout);

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<span>${esc(message)}</span>`;

  if (undoAction) {
    const undoBtn = document.createElement("button");
    undoBtn.className = "toast-undo";
    undoBtn.textContent = "Undo";
    undoBtn.onclick = async () => {
      await undoAction();
      toast.remove();
    };
    toast.appendChild(undoBtn);
  }

  container.appendChild(toast);

  if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    gsap.from(toast, { y: 20, opacity: 0, duration: 0.3, ease: "power2.out" });
  }

  toastTimeout = setTimeout(() => {
    if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.to(toast, {
        opacity: 0,
        y: 10,
        duration: 0.3,
        onComplete: () => toast.remove()
      });
    } else {
      toast.remove();
    }
  }, 6000);
}

// ============================================================================
// Event Listeners
// ============================================================================

// List Actions: Edit Artist & Remove Song
$("list").onclick = async e => {
  const editBtn = e.target.closest("[data-edit]");
  if (editBtn) {
    const eid = editBtn.dataset.edit;
    openEditModal(eid);
    return;
  }

  const delBtn = e.target.closest("[data-id]");
  if (delBtn) {
    const id = delBtn.dataset.id;
    if (!id || !songs[id]) return;

    const removedSong = { ...songs[id] };
    const { blocked = {} } = await chrome.storage.local.get("blocked");
    
    // Add to blocked and remove from active collection
    blocked[id] = 1;
    delete songs[id];
    await chrome.storage.local.set({ songs, blocked });
    render();

    // Show undo toast
    showToast(`Removed "${removedSong.title}" and blocked from future tracking`, async () => {
      const curStored = await chrome.storage.local.get(["songs", "blocked"]);
      const curSongs = curStored.songs || {};
      const curBlocked = curStored.blocked || {};

      delete curBlocked[id];
      curSongs[id] = removedSong;
      songs = curSongs;

      await chrome.storage.local.set({ songs: curSongs, blocked: curBlocked });
      render();
      showToast(`Restored "${removedSong.title}"`);
    });
  }
};

// Modal buttons
$("modalCancel").onclick = closeEditModal;
$("modalSave").onclick = saveArtistModal;
$("editArtistInput").onkeydown = e => {
  if (e.key === "Enter" && !e.isComposing) saveArtistModal();
  if (e.key === "Escape") closeEditModal();
};
$("editModal").onclick = e => {
  if (e.target === $("editModal")) closeEditModal();
};

// Language selector inside song item
$("list").onchange = async e => {
  const id = e.target.dataset?.lid;
  if (!id || !songs[id]) return;
  songs[id].lang = e.target.value;
  await chrome.storage.local.set({ songs });
  render();
};

// Search, Sort, Filter
$("q").oninput = render;
$("sort").onchange = render;
$("lang").onchange = render;

if ($("qClear")) {
  $("qClear").onclick = () => {
    $("q").value = "";
    $("q").focus();
    render();
  };
}

window.addEventListener("keydown", e => {
  if (e.key === "Escape" && $("editModal").classList.contains("active")) { closeEditModal(); return; }
  if (e.key === "/" && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    e.preventDefault();
    $("q").focus();
  }
});

// Manual Add Song
$("addBtn").onclick = async () => {
  const val = $("add").value.trim();
  const m = val.match(/(?:v=|youtu\.be\/)([\w-]{11})/);
  if (!m) {
    showToast("Please paste a valid YouTube video link");
    return;
  }
  
  const id = m[1];
  $("addBtn").disabled = true;
  const originalText = $("addBtn").innerHTML;
  $("addBtn").innerHTML = `<div class="spinner"></div><span>Adding...</span>`;

  try {
    const info = await getInfo(id);
    const { blocked = {} } = await chrome.storage.local.get("blocked");
    delete blocked[info.id];

    songs[info.id] = songs[info.id] || {
      id: info.id,
      title: info.title,
      channel: info.channel,
      artist: info.artist,
      autoLang: info.lang,
      duration: info.duration,
      plays: 1,
      first: Date.now(),
      last: Date.now(),
      times: [Date.now()]
    };

    await chrome.storage.local.set({ songs, blocked });
    $("add").value = "";
    render();
    showToast(`Added "${info.title}" to library!`);
  } catch (err) {
    console.error("Failed to add video:", err);
    showToast("Failed to fetch track information");
  } finally {
    $("addBtn").disabled = false;
    $("addBtn").innerHTML = originalText;
  }
};

// Export Handlers
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}

$("json").onclick = () => {
  download("youtube-music.json", JSON.stringify(Object.values(songs), null, 2), "application/json");
  showToast("Exported library to youtube-music.json");
};

$("csv").onclick = () => {
  const rows = Object.values(songs).map(s => [
    s.title,
    artist(s),
    s.plays,
    new Date(s.first).toISOString(),
    new Date(s.last).toISOString(),
    "https://youtu.be/" + s.id
  ]);
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const csvContent = [
    ["Title", "Artist", "Plays", "First played", "Last played", "Link"],
    ...rows
  ].map(r => r.map(q).join(",")).join("\n");

  download("youtube-music.csv", "\uFEFF" + csvContent, "text/csv;charset=utf-8");
  showToast("Exported library to youtube-music.csv");
};

// Import History Trigger
$("import").onclick = async () => {
  await chrome.storage.local.set({ importRequest: true, importStatus: "Starting history scan..." });
  chrome.tabs.create({ url: "https://www.youtube.com/feed/history" });
};

// Live Storage Event Listener (Instant UI Synchronization)
chrome.storage.onChanged.addListener(ch => {
  if (ch.importStatus) {
    const statusBox = $("status");
    const statusText = $("statusText");
    const val = ch.importStatus.newValue || "";

    if (val) {
      statusBox.classList.add("visible");
      statusText.textContent = val;
      clearTimeout(window.statusTimer);
      if (/^Done/.test(val)) window.statusTimer = setTimeout(() => statusBox.classList.remove("visible"), 8000);
    } else {
      statusBox.classList.remove("visible");
    }
  }

  if (ch.songs) {
    load();
  }
});

// Initial boot
load();
