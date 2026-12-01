// ==UserScript==
// @name         Ken — Chess.com puzzle gate
// @namespace    ken-workspace
// @version      1.1.0
// @description  Block chess.com while Ken "From my games" puzzles remain. Unlocks at pending = 0.
// @author       Ken
// @match        http://localhost:3000/*
// @match        http://127.0.0.1:3000/*
// @match        https://kentranworkspace.netlify.app/*
// @match        *://*.chess.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @connect      localhost
// @connect      127.0.0.1
// @connect      kentranworkspace.netlify.app
// ==/UserScript==

/**
 * Install: Tampermonkey (Chrome/Firefox) → Create new script → paste this file.
 *
 * 1. Log in to Ken once in the same browser — token + app URL sync automatically.
 * 2. Optional: set CHESS_COM_GATE_TOKEN + CHESS_COM_GATE_USER_ID in Ken .env and
 *    paste the same token in GATE_TOKEN_FALLBACK below.
 */

(function () {
  "use strict";

  const DEFAULT_KEN_APP_URL = "https://kentranworkspace.netlify.app";
  const AUTH_KEY = "ken-auth-token";
  /** Paste env CHESS_COM_GATE_TOKEN here if localStorage sync fails. */
  const GATE_TOKEN_FALLBACK = "";

  const host = location.hostname;
  const isKen =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.includes("kentranworkspace.netlify.app");
  const isChess = host.endsWith("chess.com");

  if (isKen) {
    try {
      const token = localStorage.getItem(AUTH_KEY);
      if (token) GM_setValue("kenAuthToken", token);
      GM_setValue("kenAppUrl", location.origin.replace(/\/$/, ""));
    } catch {
      /* ignore */
    }
    return;
  }

  if (!isChess) return;

  GM_addStyle(`
    #ken-chess-gate {
      position: fixed; inset: 0; z-index: 2147483647;
      display: flex; align-items: center; justify-content: center;
      background: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif;
      padding: 24px; text-align: center;
    }
    #ken-chess-gate .card {
      max-width: 28rem; border-radius: 16px; border: 1px solid #334155;
      background: #1e293b; padding: 28px 24px; box-shadow: 0 25px 50px rgba(0,0,0,.45);
    }
    #ken-chess-gate h1 { font-size: 1.25rem; font-weight: 700; margin: 0 0 8px; }
    #ken-chess-gate p { font-size: 0.9rem; line-height: 1.5; color: #cbd5e1; margin: 0 0 20px; }
    #ken-chess-gate a, #ken-chess-gate button.retry {
      display: inline-block; border-radius: 10px; background: #059669;
      color: #fff; font-weight: 600; font-size: 0.9rem; padding: 10px 18px;
      text-decoration: none; border: none; cursor: pointer; margin: 0 4px;
    }
    #ken-chess-gate a:hover, #ken-chess-gate button.retry:hover { background: #047857; }
    #ken-chess-gate .muted { font-size: 0.75rem; color: #94a3b8; margin-top: 16px; }
  `);

  function appUrl() {
    return (GM_getValue("kenAppUrl", DEFAULT_KEN_APP_URL) || DEFAULT_KEN_APP_URL).replace(
      /\/$/,
      "",
    );
  }

  function showBlock(data) {
    if (document.getElementById("ken-chess-gate")) return;
    document.documentElement.style.overflow = "hidden";
    const wrap = document.createElement("div");
    wrap.id = "ken-chess-gate";
    const trainUrl = data.trainUrl || appUrl() + "/chess/games";
    wrap.innerHTML = `
      <div class="card">
        <h1>${data.title || "Finish your game puzzles first"}</h1>
        <p>${data.message || `You still have ${data.pending} puzzle(s) to solve.`}</p>
        <a href="${trainUrl}" target="_blank" rel="noopener">Open From my games →</a>
        <button type="button" class="retry" id="ken-chess-gate-retry">Check again</button>
        <p class="muted">Ken puzzle gate · ${appUrl()}</p>
      </div>
    `;
    (document.body || document.documentElement).appendChild(wrap);
    document.getElementById("ken-chess-gate-retry")?.addEventListener("click", () => {
      wrap.remove();
      document.documentElement.style.overflow = "";
      checkGate();
    });
  }

  function hideBlock() {
    document.getElementById("ken-chess-gate")?.remove();
    document.documentElement.style.overflow = "";
  }

  function showLoginBlock() {
    showBlock({
      title: "Log in to Ken first",
      pending: "?",
      message:
        "Open your Ken app in this browser and log in, then reload chess.com. Tampermonkey syncs your token automatically.",
      trainUrl: appUrl(),
    });
  }

  function showUnreachableBlock(detail) {
    showBlock({
      title: "Ken app unreachable",
      pending: "?",
      message:
        detail ||
        "Could not reach Ken to verify puzzles. Chess.com stays blocked until the check succeeds.",
      trainUrl: appUrl() + "/chess/games",
    });
  }

  function authHeaders() {
    const token = GM_getValue("kenAuthToken", "") || GATE_TOKEN_FALLBACK;
    const headers = {};
    if (!token) return null;
    if (GATE_TOKEN_FALLBACK && token === GATE_TOKEN_FALLBACK) {
      headers["X-Chess-Gate-Token"] = token;
    } else {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  let checking = false;

  function checkGate() {
    if (checking) return;
    checking = true;

    const headers = authHeaders();
    if (!headers) {
      checking = false;
      showLoginBlock();
      return;
    }

    GM_xmlhttpRequest({
      method: "GET",
      url: `${appUrl()}/api/chess/game-puzzles/gate`,
      headers,
      onload(res) {
        checking = false;
        if (res.status === 401) {
          showLoginBlock();
          return;
        }
        if (res.status !== 200) {
          showUnreachableBlock(
            `Gate API returned HTTP ${res.status}. Update Ken app or check Tampermonkey @connect.`,
          );
          return;
        }
        try {
          const data = JSON.parse(res.responseText);
          if (data.blocked) {
            showBlock(data);
          } else {
            hideBlock();
          }
        } catch {
          showUnreachableBlock("Gate API returned invalid JSON.");
        }
      },
      onerror() {
        checking = false;
        showUnreachableBlock(
          "Network error reaching Ken. Add @connect for your Ken URL in Tampermonkey, or open Ken once while logged in.",
        );
      },
      ontimeout() {
        checking = false;
        showUnreachableBlock("Gate check timed out.");
      },
      timeout: 15000,
    });
  }

  function boot() {
    checkGate();
    window.setInterval(checkGate, 60_000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
