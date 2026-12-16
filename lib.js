/*
 * Qraft 共通部品（host.html / play.html から読み込む ES モジュール）
 *
 * ・Firebase の初期化と匿名ログイン
 * ・サーバー時刻（端末の時計ずれの影響を受けないため、時間はすべてサーバー時刻で測る）
 * ・スコア式
 * ・見た目まわり：背景の読み込みと切り替え、順位のアニメーション、紙吹雪、QR
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { connectAuthEmulator, initializeAuth, signInAnonymously, browserSessionPersistence, indexedDBLocalPersistence,
         GoogleAuthProvider, signInWithPopup, signOut, browserPopupRedirectResolver }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { connectDatabaseEmulator, getDatabase, ref, set, get, update, remove, onValue, serverTimestamp, push }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

export { ref, set, get, update, remove, onValue, serverTimestamp, push };

export const app = initializeApp(window.QRAFT_FIREBASE);
/*
 * 通常はブラウザに匿名ユーザーを保存する（再読み込みしても同じ人として戻れる）。
 * ただし同じブラウザの複数タブは同じユーザーになるので、1台で複数人ぶんを試すときは
 * アドレスの末尾に ?sess=1 を付ける。そのタブだけ別のユーザーとして扱う。
 */
var useSession = /[?&]sess=1/.test(location.search);
export const auth = initializeAuth(app, {
  persistence: useSession ? browserSessionPersistence : indexedDBLocalPersistence
});
export const db = getDatabase(app);
/*
 * テスト用：自分のPC（localhost）で ?emu=1 を付けて開いたときだけ、Firebase エミュレーターにつなぐ。
 * 一度付ければ、そのタブで別の画面へ移っても続く。公開サイトでは何もしない。（tests/ の自動テストが使う）
 */
export const EMU = (function () {
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return false;
  try { if (/[?&]emu=1/.test(location.search)) sessionStorage.setItem('qraft.emu', '1'); return sessionStorage.getItem('qraft.emu') === '1'; } catch (e) { return /[?&]emu=1/.test(location.search); }
})();
if (EMU) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectDatabaseEmulator(db, '127.0.0.1', 9000); }

/* サーバー時刻 = 端末の時刻 + Firebase が教えてくれるずれ */
let offset = 0;
onValue(ref(db, '.info/serverTimeOffset'), function (s) { offset = s.val() || 0; });
export function serverNow() { return Date.now() + offset; }

/*
 * 匿名ログイン。
 * ★authStateReady() を待ってから currentUser を見る。待たずに signInAnonymously
 *   すると、リロードのたびに新しい uid が発行され、再接続（同じ人として戻る）ができない。
 */
export async function signIn() {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  try {
    var cred = await signInAnonymously(auth);
    return cred.user;
  } catch (e) {
    throw new Error('匿名ログインに失敗しました（' + (e.code || e.message) +
      '）。Firebase の Authentication で「匿名」が有効か確認してください。');
  }
}

/*
 * 先生だけの Google ログイン（2026-12-16）。
 * 匿名の ID はサイトのデータを消すと別の ID になるので、先生の画面は Google の ID を admins に登録する。
 * ログアウトしたあとは、次の signIn() が匿名でログインし直す。児童・生徒の画面は匿名のまま。
 */
export function isGoogleUser() {
  return !!auth.currentUser && auth.currentUser.providerData.some(function (p) { return p.providerId === 'google.com'; });
}
/* el に「Googleでログイン」か「ログアウト」を出す。showMail は投影しない画面だけ true */
export function mountTeacherAccount(el, showMail) {
  var on = isGoogleUser(), note = document.createElement('span'), b = document.createElement('button'), msg = document.createElement('span');
  b.type = 'button'; b.className = on ? 'btn sub' : 'main btn'; b.id = on ? 'btnLogout' : 'btnGoogle'; b.textContent = on ? 'ログアウト' : 'Googleでログイン';
  note.textContent = on ? (showMail ? auth.currentUser.email || '' : 'Googleでログイン中') + ' ' : '';
  msg.setAttribute('role', 'status');
  b.onclick = async function () {
    msg.textContent = '';
    try {
      if (on) await signOut(auth);
      else {
        var g = new GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' });
        await signInWithPopup(auth, g, browserPopupRedirectResolver);
      }
      location.reload();
    } catch (e) {
      var c = e.code || e.message;
      if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return;
      msg.textContent = ' ' + (c === 'auth/popup-blocked' ? 'ログインの窓がブロックされました。ポップアップを許可して、もう一度押してください。' : 'できませんでした（' + c + '）');
    }
  };
  el.replaceChildren(note, b, msg);
}

/* 正解のみ 1000 × (1 − 経過 ÷ 制限 ÷ 2)。出題直後=1000点、時間切れ直前=約500点 */
export function calcScore(elapsedMs, limitMs) {
  var r = Math.min(Math.max(elapsedMs, 0), limitMs) / limitMs;
  return Math.round(1000 * (1 - r / 2));
}

/* 選択肢の色としるし。色だけに頼らないよう、しるしも付ける。
   2026-11-17：図形（▲◆●■）を理科のしるし（フラスコ・地球・いなずま・葉）に、4色を少しずらした（Qraft 独自の見た目にするため）。
   icon は 24x24 の SVG の path。5択・6択目は文字のまま */
export const CHOICE_STYLE = [
  { shape: '▲', color: '#f2553a', icon: ['M9 2h6v2h-1v5.2l5.3 9.1c.8 1.4-.2 3.2-1.8 3.2H6.5c-1.6 0-2.6-1.8-1.8-3.2L10 9.2V4H9V2zm.3 12.5h5.4L12 10l-2.700 4.500z'] },
  { shape: '◆', color: '#1f8fe5', icon: ['M12 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4z', 'M2.2 15.8c-.6-1.600 2.900-4.600 7.900-6.700s9.500-2.500 10.100-.9l1.600-.6c-1.100-2.900-6.800-2.400-12.400 0S-.5 13.500.6 16.400l1.600-.6z', 'M21.800 8.200c.6 1.600-2.900 4.600-7.900 6.700s-9.500 2.500-10.100.9l-1.600.6c1.100 2.900 6.800 2.400 12.400 0s9.900-5.900 8.800-8.800l-1.600.6z'] },
  { shape: '●', color: '#ffb41f', icon: ['M13.5 1 4 13.5h6L8.500 23 20 9.500h-6.500L13.500 1z'] },
  { shape: '■', color: '#35b37a', icon: ['M21 3C11 3 4 7.500 4 15c0 1.300.3 2.400.8 3.400L3 21l1.600 1.200 1.900-2.300c1.200.7 2.600 1.100 4.200 1.100C18 21 21.500 13 21 3z'] },
  { shape: '★', color: '#8e44ad' },        /* 5択・6択のとき */
  { shape: '⬢', color: '#e67e22' }
];

/* 選択肢のしるし（白い丸の中）。しるしの絵が無い番号（5択・6択目）は文字を出す */
export function shapeEl(idx) {
  var st = CHOICE_STYLE[idx], s = document.createElement('span'); s.className = 'sh';
  if (!st || !st.icon) { s.textContent = st ? st.shape : ''; return s; }
  var NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('aria-hidden', 'true');
  st.icon.forEach(function (d) { var p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); v.appendChild(p); });
  s.appendChild(v); return s;
}

export const RESULT_SEC = 8;   /* 正解と分布を見せる秒数 */
export const RANK_SEC = 7;     /* ランキングを見せる秒数（順位が入れ替わる動きを見せるため、少し長め） */

export function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
export function shuffle(a) {
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* ====================================================================
   画面まわりの小道具
   ==================================================================== */
export function $(id) { return document.getElementById(id); }
export function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (cls && /(^| )banner( |$)/.test(cls)) e.setAttribute('role', 'status'); return e; }   /* banner＝結果の知らせ。読み上げソフトに伝える */
export function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

/* OS の「視差効果を減らす」設定の人には、動きを出さない */
export const motionOn = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

/* 画面を切り替える（.screen のうち、指定した1つだけ表示。表示のたびにCSSの動きが最初から再生される） */
export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('on', s.id === id); });
  /* 結果の画面（正解・不正解・時間切れ）に切りかわったら、見出しと答えを読み上げソフトに伝える */
  var sc = document.getElementById(id);
  if (sc && sc.classList.contains('res')) {
    var live = document.getElementById('sr-live');
    if (!live) { live = document.createElement('div'); live.id = 'sr-live'; live.className = 'sr-only'; live.setAttribute('aria-live', 'assertive'); document.body.appendChild(live); }
    var h = sc.querySelector('h2'), a = sc.querySelector('.ans');
    live.textContent = (h ? h.textContent : '') + ' ' + (a ? a.textContent : '');
  }
}

/* 時間差のアニメーションの管理（画面が替わるときにまとめて止める） */
var timers = [], rafs = [];
export function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); return t; }
export function stopAnim() { timers.forEach(clearTimeout); timers = []; rafs.forEach(cancelAnimationFrame); rafs = []; }

export function countUp(node, to, dur, delay, comma) {
  var f = function (v) { node.textContent = comma ? fmt(v) : Math.round(v); };
  if (!motionOn) { f(to); return; }
  f(0);
  later(function () {
    var t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      f(to * e);
      if (k < 1) rafs.push(requestAnimationFrame(step));
    })(t0);
  }, delay);
}

/* 紙吹雪 */
var COLORS = ['#ffd23f', '#ff5fa2', '#35e0ff', '#8bf0b0', '#fff', '#ff9f1c'];
export function confetti(box, n) {
  box.textContent = '';
  if (!motionOn) return;
  for (var i = 0; i < n; i++) {
    var s = document.createElement('span');
    s.style.left = Math.random() * 100 + '%'; s.style.background = COLORS[i % COLORS.length];
    s.style.animationDuration = (3 + Math.random() * 3) + 's'; s.style.animationDelay = (-Math.random() * 6) + 's';
    s.style.transform = 'rotate(' + Math.random() * 360 + 'deg)';
    box.appendChild(s);
  }
}

/* QR（ライブラリが読めなかったら null を返す。呼び出し側で隠す） */
export function qrSvg(url) {
  try {
    if (typeof window.qrcode !== 'function') return null;
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (e) { return null; }
}

/* ====================================================================
   順位のアニメーション
   rows: [{nick, prev, total, from, to, mv}]
     prev/total … この問題の前後の得点  from/to … 表示中の5人の中での前後の位置（0始まり）
     mv … 全体の順位の上下（前の順位 − 今の順位。正なら上がった）
   前の順位で見せる → 得点が増えて棒が伸びる → 追い抜いたカードが持ち上がって入れ替わる → ▲▼の印
   ==================================================================== */
export function buildRank(box, rows, meNick) {
  box.textContent = '';
  var n = rows.length;
  box.style.height = 'calc(3.6em * ' + n + ' - .9em)';
  var max = Math.max.apply(null, rows.map(function (r) { return r.total; })) || 1;

  rows.forEach(function (r) {
    var row = el('div', 'row' + (r.nick === meNick ? ' me' : ''));
    row.innerHTML = '<span class="no"></span><div class="bar2"><i></i><span></span></div><span class="delta"></span><span class="pt"></span><span class="mv"></span>';
    var nsp = row.querySelector('.bar2 span'); nsp.textContent = '';
    if (r.u || r.av) { var ra = avatarEl(r.av, r.u); ra.classList.add('rkav'); nsp.appendChild(ra); }
    nsp.appendChild(document.createTextNode(r.nick));
    r.el = row; box.appendChild(row);
  });
  function place(r, idx, pts, w) {
    r.el.style.setProperty('--pos', idx);
    r.el.querySelector('.no').textContent = idx + 1; r.el.dataset.rank = idx + 1;
    r.el.querySelector('.pt').textContent = fmt(pts);
    r.el.querySelector('.bar2 i').style.width = w + '%';
  }
  function mark(r) {
    var mv = r.el.querySelector('.mv'), d = r.mv || 0;
    mv.textContent = d > 0 ? '▲' + d : d < 0 ? '▼' + (-d) : '－';
    mv.className = 'mv show ' + (d > 0 ? 'up' : d < 0 ? 'dn' : 'eq');
  }
  function delta(r) { return r.total - r.prev; }

  if (!motionOn) {
    rows.forEach(function (r) {
      place(r, r.to, r.total, r.total / max * 100); mark(r);
      var dl = r.el.querySelector('.delta'); dl.textContent = delta(r) ? '+' + delta(r) : '';
    });
    return;
  }

  /* ① 前の順位で表示 */
  rows.forEach(function (r) { r.el.style.transition = 'none'; place(r, r.from, r.prev, r.prev / max * 100); });
  void box.offsetWidth; rows.forEach(function (r) { r.el.style.transition = ''; });

  /* ② 得点が増える */
  later(function () {
    rows.forEach(function (r) {
      var dl = r.el.querySelector('.delta'), d = delta(r);
      if (d) { dl.textContent = '+' + d; dl.classList.add('show'); }
      r.el.querySelector('.bar2 i').style.width = (r.total / max * 100) + '%';
      var pt = r.el.querySelector('.pt'), t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3);
        pt.textContent = fmt(r.prev + (r.total - r.prev) * e);
        if (k < 1) rafs.push(requestAnimationFrame(step));
      })(t0);
    });
  }, 900);

  /* ③ 順位が入れ替わる */
  later(function () {
    rows.forEach(function (r) {
      if (r.to < r.from) r.el.classList.add('lift');
      r.el.style.setProperty('--pos', r.to);
    });
    later(function () { rows.forEach(function (r) { r.el.querySelector('.no').textContent = r.to + 1; r.el.dataset.rank = r.to + 1; }); }, 350);
  }, 2400);

  /* ④ 上がった・下がったの印 */
  later(function () {
    rows.forEach(function (r) { r.el.classList.remove('lift'); mark(r); r.el.querySelector('.delta').classList.remove('show'); });
  }, 3500);
}

/* ====================================================================
   背景
   ・ポップ・森・夕やけ は CSS だけで描く。それ以外は画像（img/bg/）。
   ・一覧は img/bg/backgrounds.json（画像の key・名前・暗い膜の濃さ scrim・左右の余白 safe・平均色）。
   ・選ぶのは先生だけ。選んだ key は rooms/<PIN>/state/bg に入り、生徒の画面にも同じ背景が出る。
   ==================================================================== */
var CSS_BGS = {
  pop:    { name: 'ポップ', thumb: 'linear-gradient(160deg,#6a35e8,#2a1280)' },
  forest: { name: '森',     thumb: 'linear-gradient(170deg,#25a862,#062f24)' },
  sunset: { name: '夕やけ', thumb: 'linear-gradient(180deg,#f4605d,#c13584 55%,#4b1d8a)' }
};
var BG_ORDER = ['pop', 'space', 'sea', 'lab', 'forest', 'sunset', 'arcade', 'fantasy', 'safari', 'chalk'];
export var BG_DEFAULT = 'pop';

export async function loadBackgrounds() {
  var man = [];
  try { man = await (await fetch('img/bg/backgrounds.json', { cache: 'no-cache' })).json(); } catch (e) {}
  var by = {}; man.forEach(function (m) { by[m.key] = m; });
  var list = [];
  BG_ORDER.forEach(function (k) {
    if (CSS_BGS[k]) list.push({ key: k, name: CSS_BGS[k].name, thumb: CSS_BGS[k].thumb });
    else if (by[k]) list.push({ key: k, name: by[k].name, img: by[k].file, thumbImg: by[k].thumb, scrim: by[k].scrim, safe: by[k].safe, avg: by[k].avg });
  });
  return list;
}

var currentBg = null;
export function applyBg(key, list, instant) {
  var b = list.filter(function (x) { return x.key === key; })[0] || list[0];
  if (!b || currentBg === b.key) return;
  var de = document.documentElement, app = $('app'), fade = document.querySelector('.bgfade'), deco = document.querySelector('.deco');
  function set() {
    if (b.img) {
      de.dataset.bg = 'image';
      de.style.setProperty('--bgimg', 'linear-gradient(rgba(0,0,0,' + b.scrim + '),rgba(0,0,0,' + b.scrim + ')), url("' + b.img + '")');
      de.style.setProperty('--safe', b.safe + 'cqw');
      ['--bg1', '--bg2', '--bg3'].forEach(function (v) { de.style.setProperty(v, b.avg); });
    } else {
      de.dataset.bg = b.key;
      ['--bgimg', '--safe', '--bg1', '--bg2', '--bg3'].forEach(function (v) { de.style.removeProperty(v); });
    }
    if (deco) deco.style.opacity = '';
  }
  function go() {
    currentBg = b.key;
    if (instant || !motionOn || !fade || !app) { set(); return; }
    /* 旧い背景の写しを重ねてから新しい背景に替え、写しをゆっくり消す */
    fade.style.transition = 'none'; fade.style.backgroundImage = getComputedStyle(app).backgroundImage; fade.style.opacity = '1';
    if (deco) deco.style.opacity = '0';
    void fade.offsetWidth;
    set();
    fade.style.transition = 'opacity .9s ease'; fade.style.opacity = '0';
  }
  if (b.img) { var im = new Image(); im.onload = go; im.onerror = go; im.src = b.img; } else go();
}

/* 背景の選択パネル（先生用）。.bgpick .sw と .bgrow の中に見本付きのボタンを並べる */
export function buildBgPickers(list, current, onPick) {
  document.querySelectorAll('.bgpick .sw, .bgrow').forEach(function (box) {
    box.textContent = '';
    list.forEach(function (b) {
      var btn = el('button'); btn.type = 'button'; btn.dataset.bg = b.key;
      var i = el('i'); i.style.backgroundImage = b.thumbImg ? 'url("' + b.thumbImg + '")' : b.thumb;
      btn.appendChild(i); btn.appendChild(document.createTextNode(b.name));
      btn.onclick = function () {
        markBg(b.key); onPick(b.key);
        document.querySelectorAll('.bgpick').forEach(function (p) { p.classList.remove('open'); });
      };
      box.appendChild(btn);
    });
  });
  document.querySelectorAll('.bgpick .fab').forEach(function (f) {
    f.onclick = function (e) {
      e.stopPropagation();
      var p = f.parentNode, was = p.classList.contains('open');
      document.querySelectorAll('.bgpick').forEach(function (x) { x.classList.remove('open'); });
      if (!was) p.classList.add('open');
    };
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.bgpick')) document.querySelectorAll('.bgpick').forEach(function (p) { p.classList.remove('open'); });
  });
  markBg(current);
}
export function markBg(key) {
  document.querySelectorAll('.bgpick .sw button, .bgrow button').forEach(function (b) { b.classList.toggle('on', b.dataset.bg === key); });
}
export function savedBg() { try { return localStorage.getItem('qraft.bg') || BG_DEFAULT; } catch (e) { return BG_DEFAULT; } }
export function saveBg(k) { try { localStorage.setItem('qraft.bg', k); } catch (e) {} }

/* 共通の背景・飾りの土台を #app の先頭に差し込む */
export function mountStage() {
  var app = $('app');
  app.classList.add('bg');
  var fade = el('div', 'bgfade'); var deco = el('div', 'deco');
  for (var i = 0; i < 10; i++) deco.appendChild(el('i'));
  app.insertBefore(deco, app.firstChild); app.insertBefore(fade, app.firstChild);
}


/* ====================================================================
   問題セット
   ・暗号化した問題ファイル（{enc:1, salt, iv, ct, iter}）を、先生が入れたパスワードで開く。
     鍵は PBKDF2-SHA256 でパスワードから作り、AES-GCM で復号する（tools/encrypt.js と対）。
     暗号文のままでは、公開リポジトリのファイルを見つけても中身（問題・正解）は読めない。
   ==================================================================== */
function b64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }

export async function decryptSet(enc, password) {
  var km = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256' },
    km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  try {
    var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch (e) {
    throw new Error('パスワードが違います');
  }
}

/*
 * 問題を、ゲームで使う形にそろえる。
 *   choices … 文字列、または {t:文字, image:画像}   answer … 正解の番号（または、どれでも正解の番号の配列）
 *   answers … 全部選べたら正解（複数選択）          shuffle:false で選択肢を入れ替えない
 * 戻り値: {text, image, choices:[{t,image}], correct:[番号...], multi}
 */
export function prepareQuestion(q, doShuffle) {
  if (q.type === 'text') {
    return { type: 'text', text: q.q, image: q.image || null, imageAlt: q.imageAlt || '', ex: q.ex || '', choices: [], correct: [], multi: false,
             accept: q.accept.slice(), numeric: isNumericList(q.accept) };
  }
  var choices = q.choices.map(function (c) { return typeof c === 'string' ? { t: c, image: null } : { t: c.t || '', image: c.image || null, alt: c.alt || '' }; });   /* alt＝画像の説明文（読み上げ用） */
  var order = choices.map(function (_, i) { return i; });
  if (doShuffle && q.shuffle !== false) shuffle(order);
  var multi = Array.isArray(q.answers);
  var src = multi ? q.answers : (Array.isArray(q.answer) ? q.answer : [q.answer]);
  return {
    text: q.q, image: q.image || null, imageAlt: q.imageAlt || '', ex: q.ex || '',   /* ex＝解説（先生が確認したもの） */
    choices: order.map(function (i) { return choices[i]; }),
    correct: src.map(function (a) { return order.indexOf(a); }).sort(function (a, b) { return a - b; }),
    multi: multi
  };
}
export function maskOf(list) { return list.reduce(function (m, i) { return m | (1 << i); }, 0); }
/* 選んだ答え（ビットの数）が正解か。複数選択は全部そろって正解、1つ選ぶ問題で正解がいくつもあるときは、どれを選んでも正解（2026-12-04） */
export function isMaskCorrect(q, mask) { return q.multi ? mask === maskOf(q.correct) : q.correct.some(function (i) { return mask === (1 << i); }); }

/* ====================================================================
   入力式（答えを打ち込む問題）の判定
   ・全角/半角・大文字/小文字・空白・「、。・」括弧を無視して比べる
   ・カタカナとひらがなは同じものとして扱う
   ・数値は、数として比べる（0.40 と 0.4 は同じ）。数値の答えには、2.7g のように単位がついていても正解にする
   ・Kahootの「正解の候補（漢字とひらがななど）」は、そのまま accept の配列に入っている
   ==================================================================== */
export function normText(s) {
  s = String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/\u2212/g, '-');
  s = s.replace(/[\s\u3000]+/g, '').replace(/[、。,，・･「」『』()\[\]【】'"“”‘’]/g, '');
  s = s.replace(/\.+$/, '');
  return s.replace(/[\u30a1-\u30f6]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });   /* カタカナ → ひらがな */
}
var NUM = /^[+-]?\d+(\.\d+)?$/;
function numOf(n) { return NUM.test(n) ? Number(n) : null; }
export function isNumericList(accept) { return accept.length > 0 && accept.every(function (a) { return numOf(normText(a)) !== null; }); }

export function isTextCorrect(input, accept) {
  var x = normText(input);
  if (!x) return false;
  var xn = numOf(x);
  for (var i = 0; i < accept.length; i++) {
    var a = normText(accept[i]);
    if (!a) continue;
    if (x === a) return true;
    var an = numOf(a);
    if (an !== null) {
      if (xn !== null && Math.abs(xn - an) <= 1e-9 * Math.max(1, Math.abs(an))) return true;
      var m = /^([+-]?\d+(\.\d+)?)([a-z\u03bc\u00b0%\/^\u00b2\u00b3\u00b7\-\d\u2103\u03c9]{1,10})$/.exec(x);   /* 数値＋単位（英字・記号）: 2.7g, 27cm, 100℃ */
      if (m && /^[^\d]/.test(m[3]) && Math.abs(Number(m[1]) - an) <= 1e-9 * Math.max(1, Math.abs(an))) return true;
    }
  }
  return false;
}

/* ====================================================================
   アバター（自分のキャラ＋かざり）。端末に覚えさせ、参加するときに players/<uid>.av に入れて全員に見せる。
   ・文字列は "キャラ番号.かざり番号"（例 "3.2"）。絵は今は絵文字（あとで画像に差し替える）。
   ==================================================================== */
export var ACCS = [
  { e: '', k: '', n: 'なし' }, { e: '🎩', k: 'hat', n: 'シルクハット' }, { e: '👑', k: 'hat', n: 'おうかん' }, { e: '🎀', k: 'hat', n: 'リボン' },
  { e: '🧢', k: 'hat', n: 'ぼうし' }, { e: '🎓', k: 'hat', n: 'がくしゃぼう' }, { e: '🎅', k: 'hat', n: 'サンタ' }, { e: '🎧', k: 'hat', n: 'ヘッドホン' },
  { e: '👓', k: 'face', n: 'めがね' }, { e: '🕶️', k: 'face', n: 'サングラス' }, { e: '🥽', k: 'face', n: 'ゴーグル' }, { e: '😷', k: 'face', n: 'マスク' }
];
export var ANIMAL_IMG = ['fox', 'panda', 'rabbit', 'bear', 'tiger', 'frog', 'monkey', 'penguin', 'lion', 'cow', 'pig', 'koala', 'hamster', 'unicorn', 'octopus', 'owl', 'dog', 'cat', 'chick', 'raccoon'];   /* ANIMALS と同じ順番。絵は img/robot/animal-*.webp */
export var ACC_IMG = ['', 'tophat', 'crown', 'bow', 'cap', 'gradcap', 'santa', 'headphones', 'glasses', 'sunglasses', 'goggles', 'mask'];   /* ACCS と同じ順番。絵は img/robot/acc-*.webp */
export function parseAv(s, uid) {
  var m = /^(\d{1,2})\.(\d{1,2})$/.exec(s || '');
  var c = m ? Number(m[1]) : hashOf(uid || '') % ANIMALS.length, a = m ? Number(m[2]) : 0;
  return { c: c < ANIMALS.length ? c : 0, a: a < ACCS.length ? a : 0 };
}
export function avatarEl(s, uid) {
  var v = parseAv(s, uid), x = el('span', 'avx'); x.dataset.av = s || '';
  if (ANIMAL_IMG[v.c]) { var im = el('img', 'avimg'); im.src = 'img/robot/animal-' + ANIMAL_IMG[v.c] + '.webp'; im.alt = ANIMALS[v.c]; im.draggable = false; x.appendChild(im); }
  else x.appendChild(document.createTextNode(ANIMALS[v.c]));
  if (v.a) { var ac = el('span', 'acc ' + ACCS[v.a].k); var ai = el('img'); ai.src = 'img/robot/acc-' + ACC_IMG[v.a] + '.webp'; ai.alt = ACCS[v.a].e; ai.draggable = false; ac.appendChild(ai); x.appendChild(ac); }
  return x;
}
export function myAvatar() { try { return localStorage.getItem('qraft.avatar') || ''; } catch (e) { return ''; } }
/* 選ぶ画面。box に「いまのキャラ」と選択肢を作る。選ぶたびに端末へ保存する */
export function mountAvatarPicker(box, uid) {
  var cur = parseAv(myAvatar(), uid);
  box.textContent = '';
  var head = el('div', 'avhead'), prev = el('div', 'avprev'), lab = el('button', 'linkbtn', 'キャラをかえる');
  lab.type = 'button'; head.appendChild(prev); head.appendChild(lab);
  var panel = el('div', 'avpanel hide'), cg = el('div', 'avgrid'), ag = el('div', 'avgrid acc');
  panel.appendChild(el('div', 'avlab', 'キャラ')); panel.appendChild(cg); panel.appendChild(el('div', 'avlab', 'かざり')); panel.appendChild(ag);
  box.appendChild(head); box.appendChild(panel);
  function str() { return cur.c + '.' + cur.a; }
  function draw() {
    prev.textContent = ''; prev.appendChild(avatarEl(str(), uid));
    [].forEach.call(cg.children, function (b, i) { b.classList.toggle('on', i === cur.c); });
    [].forEach.call(ag.children, function (b, i) { b.classList.toggle('on', i === cur.a); });
    try { localStorage.setItem('qraft.avatar', str()); } catch (e) {}
  }
  ANIMALS.forEach(function (e, i) { var b = el('button', 'avopt'); b.type = 'button'; b.appendChild(avatarEl(i + '.0', uid)); b.onclick = function () { cur.c = i; draw(); }; cg.appendChild(b); });
  ACCS.forEach(function (a, i) { var b = el('button', 'avopt'); b.type = 'button'; b.title = a.n; if (i) { var ii = el('img', 'accimg'); ii.src = 'img/robot/acc-' + ACC_IMG[i] + '.webp'; ii.alt = a.e; b.appendChild(ii); } else b.textContent = '✕'; b.onclick = function () { cur.a = i; draw(); }; ag.appendChild(b); });
  lab.onclick = function () { panel.classList.toggle('hide'); lab.textContent = panel.classList.contains('hide') ? 'キャラをかえる' : 'とじる'; if (!panel.classList.contains('hide')) setTimeout(function () { panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 50); };
  draw();
  return { get: str };
}

/* ====================================================================
   ロボットラン（Kahootの「Robot Run」に合わせた、クラス全員で協力するモード）
   ・全員のキャラが1つの群れになり、1体の巨大ロボットに追われる。
   ・各自のペースで解く。全員の正解数の合計が「チームの進捗」。目標に届けばクリア。
   ・追いつかれる（遅れすぎ／時間切れ）とライフが1つ減り、そのレベルの問題をやり直す。
   ・目標に届いたら「安全地帯」ミニゲーム。人数に上限があるゾーンを、先着で取り合う（相談してよい）。
   ・レベルは3つ。ライフは3つ（チーム共通）。
   ==================================================================== */
export var ANIMALS = ['🦊', '🐼', '🐰', '🐻', '🐯', '🐸', '🐵', '🐧', '🦁', '🐮', '🐷', '🐨', '🐹', '🦄', '🐙', '🦉', '🐶', '🐱', '🐥', '🦝'];
export function hashOf(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function avatarOf(uid) { return ANIMALS[hashOf(uid) % ANIMALS.length]; }
export var ROBOT = { levels: 3, lives: 3, Tl: 180, Zt: 20, per: [3, 3.6, 4.2], lagMax: 0.6, k: 1 };
/* 難易度（2026-11-12）：目標の正解数の倍率 k とライフ。先生が開始画面で選ぶ */
export var ROBOT_LEVELS = { easy: { n: 'やさしい', k: 0.75, lives: 4 }, normal: { n: 'ふつう', k: 1, lives: 3 }, hard: { n: 'むずかしい', k: 1.3, lives: 2 } };
/* 開始画面の選択（Tl：1レベルの秒数、diff：難易度）を ROBOT に入れる。生徒の端末は部屋の状態から同じ値を入れる */
export function setRobot(Tl, diff) { var d = ROBOT_LEVELS[diff] || ROBOT_LEVELS.normal; ROBOT.Tl = Tl || 180; ROBOT.k = d.k; ROBOT.lives = d.lives; }
/* 人数 N のときの、そのレベルの目標（チーム全体の正解数）。per は3分あたりの1人の正解数なので、時間に比例させる */
export function robotTarget(N, level) { return Math.max(3, Math.round(N * ROBOT.per[level - 1] * ROBOT.k * ROBOT.Tl / 180)); }
/* ロボットの近さ 0〜1（1で追いつかれる）。時間の進み(sec/Tl)に対して、進捗 p が遅れるほど近づく */
export function robotFrac(sec, p) { var lag = sec / ROBOT.Tl - p; return Math.max(0.04, Math.min(1.2, 0.12 + lag / ROBOT.lagMax * 0.88)); }
/* 安全地帯の定員。N人に対し、合計が N+2 以上になるようにする（レベルが上がるほど偏りが大きい） */
export function zonePlan(N, level) {
  var f = level === 1 ? [0.5, 0.5] : level === 2 ? [0.25, 0.35, 0.4] : [0.15, 0.3, 0.55];
  var caps = f.map(function (x) { return Math.max(1, Math.ceil(x * N)); });
  var sum = caps.reduce(function (a, b) { return a + b; }, 0);
  caps[caps.length - 1] += Math.max(0, N + 2 - sum);
  return caps;
}
/* ゾーンの評価：先に押した順に定員まで入れる。入れなかった人（選ばなかった人も）が「つかまった」 */
export function zoneEval(uids, runs, caps, zstart) {
  var caught = [], by = caps.map(function () { return []; });
  uids.forEach(function (id) {
    var r = runs[id];
    if (r && r.z != null && r.zt >= zstart && r.z < caps.length) by[r.z].push({ id: id, t: r.zt }); else caught.push(id);
  });
  by.forEach(function (list, z) {
    list.sort(function (a, b) { return a.t - b.t; });
    list.slice(caps[z]).forEach(function (x) { caught.push(x.id); });
  });
  return caught;
}

/* 場面（宇宙ステーションの通路）。先生の大画面と生徒の小画面で共通 */
export function mountScene(box, mini) {
  box.textContent = '';
  var sc = el('div', 'scene' + (mini ? ' mini' : '')), floor = el('div', 'floor'), robot = el('div', 'rbot'), crowd = el('div', 'crowd');
  var bi = el('img'); bi.src = 'img/robot/boss.webp'; bi.alt = '🤖'; bi.draggable = false; robot.appendChild(bi);
  sc.appendChild(crowd); sc.appendChild(robot);
  sc.appendChild(el('div', 'danger'));
  var zl = el('div', 'zones'); sc.appendChild(zl);
  box.appendChild(sc);
  var chars = {}, api = {}, prevK = {};
  /* 道が後ろへ流れる：通路の絵を左右反転でつないだ「ループ画像」を、一定の速さで横へずらし続ける。
     速さは、ロボットが近いほど速い（あわてて逃げる感じ）。安全地帯のあいだは止める */
  var LOOP_AR = 4000 / 1116, off = 0, curV = 0, tgtV = 0, lastT = performance.now();
  (function scrollLoop(now) {
    if (!sc.isConnected) return;
    var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    var hh = sc.clientHeight, kz = Math.max(1, sc.clientWidth / Math.max(1, hh) / 1.79), loopW = hh * kz * LOOP_AR;
    curV += (tgtV - curV) * Math.min(1, dt * 3);
    off = (off + curV * hh * kz * dt) % loopW;
    sc.style.backgroundSize = 'auto ' + (kz * 100) + '%';
    sc.style.backgroundPosition = (-off) + 'px 100%';
    sc.style.setProperty('--spd', curV.toFixed(2));   /* スピード線の濃さ */
    requestAnimationFrame(scrollLoop);
  })(lastT);
  function dash(c) { c.classList.remove('dash'); void c.offsetWidth; c.classList.add('dash'); setTimeout(function () { c.classList.remove('dash'); }, 950); }
  api.setPlayers = function (list) {
    var keep = {}; list.forEach(function (p) { keep[p.uid] = 1; });
    Object.keys(chars).forEach(function (u) { if (!keep[u]) { chars[u].remove(); delete chars[u]; } });
    list.forEach(function (p) {
      if (chars[p.uid]) {
        var cc = chars[p.uid]; cc.querySelector('.nm').textContent = p.nick;
        var cur = cc.querySelector('.avx');
        if (cur && cur.dataset.av !== (p.av || '')) cur.replaceWith(avatarEl(p.av, p.uid));
        return;
      }
      var c = el('div', 'ch'); var w = el('span', 'av'); w.appendChild(avatarEl(p.av, p.uid)); c.appendChild(w); c.appendChild(el('span', 'nm', p.nick));
      crowd.appendChild(c); chars[p.uid] = c;
    });
    var n = list.length;
    sc.style.setProperty('--cs', (mini ? 1.15 : Math.max(1.5, Math.min(4.2, 26 / Math.sqrt(Math.max(n, 1)) / 1.6))) + 'em');
  };
  /* ctx: {phase, frac, caps, choice:{uid:z}, order:[uid], me, caught:[uid]} */
  api.draw = function (ctx) {
    sc.dataset.phase = ctx.phase;
    var zone = ctx.phase === 'zone' || ctx.phase === 'zoneres';
    robot.style.left = (zone ? -30 : -4 + Math.min(ctx.frac, 1) * 40) + '%';
    robot.classList.toggle('near', !zone && ctx.frac > .7);
    tgtV = zone ? 0 : 0.45 + 0.75 * Math.min(1, ctx.frac || 0);        /* 場面の高さ×この値 ／秒 で道が流れる（2026-11-12 授業で「道が流れない」→ 約2倍に。近いほど速い） */
    sc.style.setProperty('--danger', zone ? 0 : Math.max(0, Math.min(1, (ctx.frac - .35) / .65)));
    zl.textContent = '';
    /* 通路の絵の「床」が、場面の縦のどこにあるか（絵は 16:9 で下に寄せて拡大。横長の場面ほど上が切れて、床が広く見える） */
    var asp = sc.clientWidth / Math.max(1, sc.clientHeight), kz = Math.max(1, asp / 1.79);
    var ft = Math.max(8, (1 - 0.44 * kz) * 100), fb = (1 - 0.06 * kz) * 100;          /* 床の上端・下端（%） */
    var y0 = ft + 9, y1 = fb - 7;                                                      /* キャラの足元が来る範囲 */
    var Z = (ctx.caps || []).length, slots = {};
    if (zone) ctx.caps.forEach(function (cap, z) {
      var zd = el('div', 'zone'); zd.style.top = (ft + 3) + '%'; zd.style.bottom = (100 - fb + 2) + '%'; zd.style.left = (6 + z * (88 / Z)) + '%'; zd.style.width = (88 / Z - 2) + '%';
      zd.appendChild(el('b', '', 'ゾーン' + 'ABC'[z])); zd.appendChild(el('small', '', '定員 ' + cap + ' 人'));
      zl.appendChild(zd);
    });
    var ids = Object.keys(chars), cnt = {};
    ids.forEach(function (u, ix) {
      var c = chars[u], h = hashOf(u), x, y, z = ctx.choice ? ctx.choice[u] : null;
      /* 通路全体に、むらなく散らす（低食い違い数列。人数が変わっても、既存の人はほぼ動かない） */
      var rx = (0.5 + ix * 0.7548776662) % 1, ry = (0.5 + ix * 0.5698402910) % 1;
      if (zone && z != null && z < Z) {
        var k = cnt[z] = (cnt[z] || 0) + 1, per = Math.max(2, Math.ceil(Math.sqrt(ctx.caps[z] * 1.6)));
        x = 6 + z * (88 / Z) + (88 / Z - 2) * (((k - 1) % per) + .5) / per; y = ft + 14 + Math.floor((k - 1) / per) * 8;
      } else if (zone) { x = 14 + (h % 70); y = fb - 4; }
      else { var xl = 46 + Math.min(1, ctx.frac || 0) * 32; x = xl + rx * (95 - xl); y = y0 + ry * (y1 - y0); }
      c.style.left = x + '%'; c.style.top = y + '%'; c.style.zIndex = Math.round(y);
      var kk = ctx.ks ? ctx.ks[u] : null;
      if (kk != null) { if (prevK[u] != null && kk > prevK[u] && !zone) dash(c); prevK[u] = kk; }
      c.classList.toggle('me', u === ctx.me);
      c.classList.toggle('out', !!(ctx.caught && ctx.caught.indexOf(u) >= 0));
      c.classList.toggle('run', !zone);
    });
  };
  return api;
}

/* ====================================================================
   問題セットの選択（先生の準備画面・クラシックとジェットチェイスで共通）
   ・学年（大きなボタン）→ 題名で検索 → 単元ごとにまとまった一覧（見出しは分野の色）
   ・見出しの「ぜんぶ選ぶ」で、その単元をまとめて選べる。選んだものは、学年・単元を替えても残る
   cfg: {sets, key(s) -> 識別子, picked(選んだものの入れ物。同じオブジェクトを使い続ける), onChange()}
   ==================================================================== */
var FIELD_COL = { '物理': '#1368ce', '化学': '#e67e22', '生物': '#1fa95b', '地学': '#8e44ad' };
export function mountSetPicker(box, cfg) {
  var sets = cfg.sets, key = cfg.key, picked = cfg.picked, gradeSel = 0, unitSel = '', GL = ['すべて', '1年', '2年', '3年'];
  box.textContent = ''; box.classList.add('pkr');
  var seg = el('div', 'pseg'), q = el('input', 'pkq'), urow = el('div', 'purow'), list = el('div', 'plist');
  q.type = 'text'; q.placeholder = '🔍 題名でさがす（例：イオン、細胞、力）'; q.autocomplete = 'off';
  box.appendChild(seg); box.appendChild(q); box.appendChild(urow); box.appendChild(list);
  q.oninput = function () { renderList(); };

  function renderHead() {
    seg.textContent = '';
    [0, 1, 2, 3].forEach(function (g) {
      var n = sets.filter(function (s) { return !g || s.grade === g; }).length;
      var b = el('button', 'pseg-b' + (g === gradeSel ? ' on' : '')); b.type = 'button';
      b.appendChild(el('b', '', GL[g])); b.appendChild(el('small', '', n + 'セット'));
      b.onclick = function () { gradeSel = g; unitSel = ''; renderHead(); renderList(); };
      seg.appendChild(b);
    });
    urow.textContent = ''; urow.classList.toggle('hide', !gradeSel);
    if (!gradeSel) return;
    var seen = {}, units = [];
    sets.filter(function (s) { return s.grade === gradeSel; }).forEach(function (s) {
      if (!seen[s.unit]) { seen[s.unit] = { unit: s.unit, uo: s.uo, f: s.field, n: 0 }; units.push(seen[s.unit]); }
      seen[s.unit].n++;
    });
    units.sort(function (a, b) { return a.uo - b.uo; });
    var all = el('button', 'pchip' + (unitSel === '' ? ' on' : ''), 'ぜんぶ'); all.type = 'button'; all.onclick = function () { unitSel = ''; renderHead(); renderList(); }; urow.appendChild(all);
    units.forEach(function (u) {
      var c = el('button', 'pchip' + (unitSel === u.unit ? ' on' : '')); c.type = 'button'; c.style.setProperty('--fc', FIELD_COL[u.f] || '#888');
      c.appendChild(el('i')); c.appendChild(document.createTextNode(u.unit + ' ' + u.n));
      c.onclick = function () { unitSel = u.unit; renderHead(); renderList(); }; urow.appendChild(c);
    });
  }

  function renderList() {
    var f = q.value.trim(), groups = {}, order = [];
    sets.filter(function (s) { return (!gradeSel || s.grade === gradeSel) && (!unitSel || s.unit === unitSel) && (!f || s.title.indexOf(f) >= 0 || (s.chapter || '').indexOf(f) >= 0); })
      .forEach(function (s) { var gk = s.grade + '|' + s.unit; if (!groups[gk]) { groups[gk] = { s: s, items: [] }; order.push(gk); } groups[gk].items.push(s); });
    order.sort(function (a, b) { return (groups[a].s.grade || 9) - (groups[b].s.grade || 9) || groups[a].s.uo - groups[b].s.uo; });
    list.textContent = '';
    order.forEach(function (gk) {
      var g = groups[gk], col = FIELD_COL[g.s.field] || '#888', head = el('div', 'pgh'); head.style.setProperty('--fc', col);
      head.appendChild(el('span', 'pgt', (g.s.grade ? g.s.grade + '年 ・ ' : '') + g.s.unit));
      head.appendChild(el('span', 'pgc', g.items.length + 'セット'));
      var allOn = g.items.every(function (s) { return picked[key(s)]; });
      var ab = el('button', 'pgall', allOn ? 'ぜんぶはずす' : 'ぜんぶ選ぶ'); ab.type = 'button';
      ab.onclick = function () { g.items.forEach(function (s) { if (allOn) delete picked[key(s)]; else picked[key(s)] = true; }); renderList(); cfg.onChange(); };
      head.appendChild(ab); list.appendChild(head);
      var chNow = null;
      g.items.forEach(function (s) {
        if (s.chapter && s.chapter !== chNow) {   /* 章の見出し（教科書の章。2026-11-18） */
          chNow = s.chapter; var chItems = g.items.filter(function (x) { return x.chapter === chNow; }), ch = el('div', 'pch'); ch.style.setProperty('--fc', col);
          ch.appendChild(el('span', '', chNow)); ch.appendChild(el('small', '', chItems.length + 'セット'));
          var chOn = chItems.every(function (x) { return picked[key(x)]; }), cb2 = el('button', 'pchall', chOn ? 'この章をはずす' : 'この章を選ぶ'); cb2.type = 'button';
          cb2.onclick = function () { chItems.forEach(function (x) { if (chOn) delete picked[key(x)]; else picked[key(x)] = true; }); renderList(); cfg.onChange(); };
          ch.appendChild(cb2); list.appendChild(ch);
        }
        var row = el('label', 'pcard' + (picked[key(s)] ? ' on' : '')); row.style.setProperty('--fc', col);
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!picked[key(s)];
        cb.onchange = function () { if (cb.checked) picked[key(s)] = true; else delete picked[key(s)]; row.classList.toggle('on', cb.checked); cfg.onChange(); };
        row.appendChild(cb); row.appendChild(el('span', 'pck'));
        row.appendChild(el('span', 'ptt', s.title));
        var meta = el('span', 'pmeta'); meta.appendChild(el('b', '', s.count + '問'));
        var t = s.types || {};
        if (t.choice) meta.appendChild(el('span', 'bdg', '選択 ' + t.choice));
        if (t.multi) meta.appendChild(el('span', 'bdg m', '複数 ' + t.multi));
        if (t.text) meta.appendChild(el('span', 'bdg t', '入力 ' + t.text));
        row.appendChild(meta); list.appendChild(row);
      });
    });
    if (!order.length) list.appendChild(el('div', 'empty', '該当するセットがありません'));
  }
  renderHead(); renderList();
  return { render: function () { renderHead(); renderList(); } };
}

/*
 * 問題の図の拡大（2026-11-12 授業で「図が小さくて記号が見えない」）。どの画面でも、問題の図（img.qimg）を押すと
 * 画面いっぱいに出し、もう一度押すか Esc で閉じる。lib.js を読みこむ画面すべてで効く
 */
export function zoomImage(src, alt, back) {
  var bg = document.createElement('div'); bg.className = 'img-zoom'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-label', '図の拡大（押すと閉じる）');
  var big = document.createElement('img'); big.src = src; big.alt = alt || ''; bg.appendChild(big);
  var t = document.createElement('span'); t.textContent = '押すと閉じる'; bg.appendChild(t);
  bg.tabIndex = 0;
  bg.onclick = function (e) { e.stopPropagation(); bg.remove(); if (back) back.focus(); };
  bg.onkeydown = function (e) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bg.onclick(e); } };
  document.body.appendChild(bg); bg.focus();
}
if (typeof document !== 'undefined') document.addEventListener('click', function (e) {
  var im = e.target && e.target.closest && e.target.closest('img.qimg');
  if (im && im.getAttribute('src') && !im.closest('.img-zoom')) zoomImage(im.src, im.alt, im);
});

/*
 * ニックネームの自動作成（2026-11-12 授業で「ニックネームを自動で作る機能」）。理科のことばで「形容＋名前」を作る。
 * ニックネームの入力欄（input#nick）がある画面では、横に「🎲 おまかせ」ボタンを出す
 */
var NICK_A = ['かがやく', 'ねむれる', 'ひかる', 'ふしぎな', 'つよい', 'はやい', 'しずかな', 'あつい', 'つめたい', 'ちいさな', 'おおきな', 'かしこい', 'ゆかいな', 'まぼろしの', 'でんせつの', 'さすらいの'];
var NICK_B = ['イオン', 'ミトコンドリア', 'マグマ', 'すいじょうき', 'ぶんし', 'げんし', 'でんし', 'ようりょくたい', 'さいぼう', 'かせき', 'すいせい', 'わくせい', 'コイル', 'でんぱ', 'プリズム', 'てこ', 'かざん', 'たいふう', 'ゾウリムシ', 'ミジンコ', 'アメーバ', 'クマムシ', 'ふりこ', 'じしゃく'];
export function randomNick() {
  var a = NICK_A[Math.floor(Math.random() * NICK_A.length)], b = NICK_B[Math.floor(Math.random() * NICK_B.length)];
  return (a + b).slice(0, 20);
}
if (typeof document !== 'undefined') (function () {
  var inp = document.getElementById('nick'); if (!inp || inp.dataset.dice) return;
  inp.dataset.dice = '1';
  var b = document.createElement('button'); b.type = 'button'; b.className = 'nick-dice'; b.textContent = '🎲 おまかせ';
  b.title = 'ニックネームを自動で作る'; b.onclick = function () { inp.value = randomNick(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); };
  inp.insertAdjacentElement('afterend', b);
})();

/* ====================================================================
   先生が記録画面の「問題」タブで手で直した問題（2026-11-17）
   qedits/<セットid>/<問題の番号（0から）> = { q:問題文, c:[選択肢…]（入力式は正解の答えの一覧）, a:正解の番号, ex:解説, t, by }
   問題を読みこむ画面（家庭練習・クラシック・リカリア・ひとりで冒険・なかまと冒険）は、読みこむときにこれを重ねる。
   原本へ書きもどすのは tools/pull_qedits.py（書きもどしたら qedits を消す）
   ==================================================================== */
/* ====================================================================
   章の移しかえ（記録画面の「問題」タブ。2026-11-18）
   chedits/<セットid> = 章の名前（同じ単元の別の章）。一覧（home/index.json）を読むときに重ねて、教科書の順に並べなおす。
   ==================================================================== */
export function applyChEdits(sets, ce) {
  if (!ce) return sets;
  var chNo = {};   /* 学年|単元|章 → 章の番号 */
  sets.forEach(function (s) { if (s.chapter) chNo[s.grade + '|' + s.unit + '|' + s.chapter] = s.ch; });
  sets.forEach(function (s, i) {
    s._o = i; s._ch0 = s.chapter; var c = ce[s.id];
    if (typeof c === 'string' && c !== s.chapter && chNo[s.grade + '|' + s.unit + '|' + c] != null) { s.chapter = c; s.ch = chNo[s.grade + '|' + s.unit + '|' + c]; s._moved = 1; }
  });
  return sets.slice().sort(function (a, b) { return (a.grade - b.grade) || ((a.uo || 0) - (b.uo || 0)) || ((a.ch || 0) - (b.ch || 0)) || (a._o - b._o); });
}
export async function loadChEdits() {
  try { await signIn(); return (await get(ref(db, 'chedits'))).val() || {}; } catch (e) { return {}; }
}
/* 問題セットの一覧（章の移しかえを重ねたもの） */
export async function loadHomeSets() {
  var r = await Promise.all([fetch('home/index.json', { cache: 'no-cache' }).then(function (x) { return x.json(); }), loadChEdits()]);
  return applyChEdits(r[0], r[1]);
}

var QE = null;
export function setIdOf(file) { return String(file).replace(/^.*\//, '').replace(/\.json$/, ''); }
export async function loadQEdits(force) {
  if (QE && !force) return QE;
  try { await signIn(); QE = (await get(ref(db, 'qedits'))).val() || {}; } catch (e) { QE = QE || {}; }
  return QE;
}
/* 1つの問題に直しを重ねる（もとの q は変えない） */
export function applyQEdit(q, x) {
  if (!x) return q;
  var o = Object.assign({}, q);
  if (typeof x.q === 'string') { o.q = x.q; o._q0 = q.q; }   /* _q0＝直す前の問題文（難問の仕分け hardq.js が使う） */
  if (typeof x.ex === 'string') o.ex = x.ex;
  if (x.c) {
    if (o.type === 'text') o.accept = Object.keys(x.c).map(function (k) { return x.c[k]; }).filter(function (v) { return typeof v === 'string' && v; });
    else if (o.choices) o.choices = o.choices.map(function (c, j) { var t = x.c[j]; if (typeof t !== 'string') return c; return typeof c === 'string' ? t : Object.assign({}, c, { t: t }); });
  }
  if (typeof x.a === 'number' && o.type !== 'text' && !Array.isArray(o.answers) && o.choices && x.a >= 0 && x.a < o.choices.length) o.answer = x.a;
  o._ed = 1;
  return o;
}
/* セットの問題すべてに直しを重ね、どのセットの何番か（_s・_i）を付ける。ed を省くと loadQEdits で読んだもの */
export function applyQEdits(setId, qs, ed) {
  var e = ((ed || QE || {})[setId]) || null;
  return (qs || []).map(function (q, i) { var o = applyQEdit(q, e && e[i]); if (o === q) o = Object.assign({}, q); o._s = setId; o._i = i; return o; });
}

/* ====================================================================
   冒険の記録（ひとりで冒険・なかまと冒険・チーム戦。2026-11-17）
   家庭練習と同じ practice/<番号>/<push> に、1回の冒険（エリアに入ってから町にもどるまで・1つの部屋）を1件で書く。
   m＝'q'（ひとりで冒険）・'p'（なかまと冒険）・'t'（チーム戦）、u＝単元id、s＝かかった秒、w＝まちがえた問題（セットid-番号）。
   1件は100問まで（こえたら分けて書く）。書けるのは合言葉を入れた本人の端末だけ（ルール）
   ==================================================================== */
function cut300(s) { return s.length <= 300 ? s : s.slice(0, s.lastIndexOf(',', 300)); }
export function makeAdvLog(mode, sidFn, yFn) {
  var L = null;
  function start(unit) { L = { u: unit || '', n: 0, k: 0, w: [], sets: {}, t0: Date.now() }; }
  function add(q, ok, qid) {
    if (!L) start('');
    var id = qid || (q && q._s != null ? q._s + '-' + (q._i + 1) : '');
    L.n++; if (ok) L.k++; else if (id) L.w.push(id);
    if (id) L.sets[id.replace(/-\d+$/, '')] = 1;
    if (L.n >= 100) { var u = L.u; flush(); start(u); }
  }
  function flush() {
    if (!L || !L.n) { L = null; return Promise.resolve(); }
    var r = L, sid = sidFn(), ks = Object.keys(r.sets); L = null;
    if (!/^[1-3]-[1-9]-[0-9]{1,2}$/.test(sid || '')) return Promise.resolve();
    var f = ks.length === 1 && ks[0].length <= 12 ? ks[0] : (r.u || 'mix');
    var v = { f: f, n: r.n, k: r.k, w: cut300(r.w.join(',')), t: serverTimestamp(), y: String(yFn()), m: mode, s: Math.min(36000, Math.round((Date.now() - r.t0) / 1000)) };
    if (r.u) v.u = r.u;
    return set(push(ref(db, 'practice/' + sid)), v).catch(function () {});
  }
  return { start: start, add: add, flush: flush, get count() { return L ? L.n : 0; } };
}

/* ---------------------------------------------------------------- 生徒ごとの問題の色（2026-11-19）
   qstat/<年度>/<番号>/<セットid> = 文字列（1問1字）。0 まだ答えていない・1 まちがえた／問題が出たまま逃げた・2 1回正解・3 2回続けて正解
   出やすさは 1＞0＞2＞3。1（赤）の問題には 📌 を付ける */
export var QST_W = [3, 4, 2, 0.5];
export function qstOf(st, q) { var s = st && q && q._s != null ? st[q._s] : ''; return s ? Number(s.charAt(q._i)) || 0 : 0; }
export function qstNext(v, ok) { return ok ? (v >= 2 ? 3 : 2) : 1; }
/* 出す順（pop で後ろから出す）。重みつきでえらんだ上から n 問だけ。なくなったら最新の色で作り直す */
export function weakQueue(pool, st, n) {
  var k = pool.map(function (q, i) { return [Math.pow(Math.random(), 1 / QST_W[qstOf(st, q)]), i]; });
  k.sort(function (a, b) { return b[0] - a[0]; });
  return k.slice(0, n || 10).map(function (x) { return x[1]; }).reverse();
}
/* 次の問題（リカリア）。p = { queue, again, rest }。queue はうしろから出す */
export function nextQ(p, pool, st) {
  if (!p.queue || !p.queue.length) { p.queue = freshQ(p, pool, st, p.last); p.rest = []; }   /* 休ませた問題は、その次の10問からまた出る */
  return (p.last = p.queue.pop());
}
/* いま並んでいない問題を、色の重みで10問。しばらく休ませる問題と直前の問題は、ほかに問題があれば入れない */
function freshQ(p, pool, st, qi, n) {
  n = n || 10;
  var k = weakQueue(pool, st, pool.length), inQ = p.queue || [], rest = p.rest || [];
  var f = k.filter(function (i) { return i !== qi && inQ.indexOf(i) < 0 && rest.indexOf(i) < 0; });
  if (!f.length) f = k.filter(function (i) { return i !== qi && inQ.indexOf(i) < 0; });
  if (!f.length && !inQ.length) f = k;
  if (pool.hr == null) return f.slice(-n);
  /* 問題の難しさ（2026-12-04）：新しく出す問題のうち、難問が hr の割合になるように1問ずつ配る（hardq.js の makePool が pool.hard・pool.hr を付ける）。片方が足りないときは、もう片方から */
  var H = f.filter(function (i) { return pool.hard[i]; }), E = f.filter(function (i) { return !pool.hard[i]; }), out = [];
  if (p.hc == null) p.hc = Math.random();
  while (out.length < n && (H.length || E.length)) {
    var c = p.hc + pool.hr, w = c >= 1 - 1e-9; p.hc = w ? c - 1 : c;
    var from = w ? (H.length ? H : E) : (E.length ? E : H);
    out.push(from.pop());
  }
  return out.reverse();   /* うしろから出す */
}
/* まちがえた問題は3〜6問あとにもう一度。続けて3回まちがえたら、しばらく休ませて先へ進む（同じ問題ばかりになって進めなかった。2026-12-04） */
export function requeueQ(p, qi, ok, pool, st) {
  p.again = p.again || {};
  if (ok) { delete p.again[qi]; return; }
  p.again[qi] = (p.again[qi] || 0) + 1;
  if (p.again[qi] >= 3) { delete p.again[qi]; p.rest = (p.rest || []).filter(function (i) { return i !== qi; }).concat(qi).slice(-10); return; }
  if (p.queue.length < 6) p.queue = freshQ(p, pool, st, qi, 6 - p.queue.length).concat(p.queue);   /* 残りが少ないと、すぐ同じ問題にもどるので足す */
  var pos = Math.min(p.queue.length, 3 + Math.floor(Math.random() * 4)); p.queue.splice(p.queue.length - pos, 0, qi);
}
export function qstSet(st, q, v) {
  if (!st || !q || q._s == null || !/^[a-z0-9-]{1,24}$/.test(q._s) || q._i > 399) return false;
  var s = st[q._s] || ''; while (s.length <= q._i) s += '0';
  st[q._s] = s.slice(0, q._i) + v + s.slice(q._i + 1); return true;
}
/* 本人の端末用：読みこみ・答えたら書く */
export function makeQStat(sidFn, yFn) {
  var ST = {}, loaded = {};
  function path() { var sid = sidFn(); return /^[1-3]-[1-9]-[0-9]{1,2}$/.test(sid || '') ? 'qstat/' + yFn() + '/' + sid : ''; }
  async function load(setIds) {
    var p = path(); if (!p) return ST;
    await Promise.all((setIds || []).filter(function (id) { return !loaded[id]; }).map(async function (id) {
      try { var v = (await get(ref(db, p + '/' + id))).val(); if (typeof v === 'string') ST[id] = v; loaded[id] = 1; } catch (e) {}
    }));
    return ST;
  }
  function mark(q, ok) { var p = path(); if (!p || !qstSet(ST, q, qstNext(qstOf(ST, q), ok))) return; set(ref(db, p + '/' + q._s), ST[q._s]).catch(function () {}); }
  function skip(q) { var p = path(); if (!p || !qstSet(ST, q, 1)) return; set(ref(db, p + '/' + q._s), ST[q._s]).catch(function () {}); }
  function markId(id, ok) { var m = /^([a-z0-9-]{1,24})-([0-9]{1,3})$/.exec(id || ''); if (m) mark({ _s: m[1], _i: Number(m[2]) - 1 }, ok); }
  return { st: ST, load: load, mark: mark, skip: skip, markId: markId };
}
/* 先生の端末（チーム戦）用：生徒の色を読む。読めなければ空（ふつうの出し方になる） */
export async function loadQStatOf(y, sid, setIds) {
  var st = {}; if (!/^[1-3]-[1-9]-[0-9]{1,2}$/.test(sid || '')) return st;
  await Promise.all((setIds || []).map(async function (id) { try { var v = (await get(ref(db, 'qstat/' + y + '/' + sid + '/' + id))).val(); if (typeof v === 'string') st[id] = v; } catch (e) {} }));
  return st;
}
