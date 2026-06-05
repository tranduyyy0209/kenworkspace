// ==UserScript==
// @name         Ken — Chess.com puzzle gate
// @namespace    ken-workspace
// @version      1.0.0
// @description  Block chess.com while Ken "From my games" puzzles remain. Unlocks at pending = 0.
// @author       Ken
// @match        http://localhost:3000/*
// @match        http://127.0.0.1:3000/*
// @match        *://*.chess.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @connect      localhost
// @connect      127.0.0.1
// ==/UserScript==

/**
 * Install: Tampermonkey (Chrome/Firefox) → Create new script → paste this file.
 *
 * 1. Set KEN_APP_URL below to your Ken app (localhost or production).
 * 2. Log in to Ken once in the same browser — token syncs automatically.
 * 3. Optional: set CHESS_COM_GATE_TOKEN in Ken .env + paste same value in
 *    GATE_TOKEN_FALLBACK if localStorage sync fails.
 */

(function () {
  "use strict";

  const KEN_APP_URL = "https://kenworkspace.netlify.app";
  const AUTH_KEY = "ken-auth-token";
  const GATE_TOKEN_FALLBACK = "";

  const host = location.hostname;
  const isKen =
    host === "localhost" || host === "127.0.0.1" || host.includes("ken");
  const isChess = host.endsWith("chess.com");

  if (isKen) {
    try {
      const token = localStorage.getItem(AUTH_KEY);
      if (token) GM_setValue("kenAuthToken", token);
      GM_setValue("kenAppUrl", KEN_APP_URL);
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
    #ken-chess-gate a {
      display: inline-block; border-radius: 10px; background: #059669;
      color: #fff; font-weight: 600; font-size: 0.9rem; padding: 10px 18px;
      text-decoration: none;
    }
    #ken-chess-gate a:hover { background: #047857; }
  `);

  function showBlock(data) {
    if (document.getElementById("ken-chess-gate")) return;
    document.documentElement.style.overflow = "hidden";
    const wrap = document.createElement("div");
    wrap.id = "ken-chess-gate";
    wrap.innerHTML = `
      <div class="card">
        <h1>Finish your game puzzles first</h1>
        <p>${data.message || `You still have ${data.pending} puzzle(s) to solve.`}</p>
        <a href="${data.trainUrl || KEN_APP_URL + "/chess/games"}" target="_blank" rel="noopener">
          Open From my games →
        </a>
      </div>
    `;
    (document.body || document.documentElement).appendChild(wrap);
  }

  function showLoginBlock() {
    showBlock({
      pending: "?",
      message:
        "Log in to your Ken app in this browser first (same tab session), then reload chess.com.",
      trainUrl: GM_getValue("kenAppUrl", KEN_APP_URL),
    });
  }

  function checkGate() {
    const appUrl = GM_getValue("kenAppUrl", KEN_APP_URL).replace(/\/$/, "");
    const token = GM_getValue("kenAuthToken", "") || GATE_TOKEN_FALLBACK;
    const headers = {};
    if (token) {
      if (GATE_TOKEN_FALLBACK && token === GATE_TOKEN_FALLBACK) {
        headers["X-Chess-Gate-Token"] = token;
      } else {
        headers.Authorization = `Bearer ${token}`;
      }
    } else {
      showLoginBlock();
      return;
    }

    GM_xmlhttpRequest({
      method: "GET",
      url: `${appUrl}/api/chess/game-puzzles/gate`,
      headers,
      onload(res) {
        if (res.status === 401) {
          showLoginBlock();
          return;
        }
        if (res.status !== 200) return;
        try {
          const data = JSON.parse(res.responseText);
          if (data.blocked) showBlock(data);
        } catch {
          /* ignore */
        }
      },
      onerror() {
        showBlock({
          pending: "?",
          message:
            "Could not reach Ken app. Start the dev server or check KEN_APP_URL in the script.",
          trainUrl: appUrl + "/chess/games",
        });
      },
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkGate);
  } else {
    checkGate();
  }
})();
